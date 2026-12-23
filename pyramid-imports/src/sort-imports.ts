import type { Parser } from "prettier";
import { loadParser } from "./prettier-parser";

const AST_NODE_TYPES = {
  FILE: "File",
  IMPORT: "ImportDeclaration",
  IMPORT_EQUALS: "TSImportEqualsDeclaration",
  NAMED_IMPORT: "ImportSpecifier",
} as const;

interface ISourceRange {
  end: number;
  start: number;
}

interface IImportEntry extends ISourceRange {
  text: string;
  sortLength: number;
  multiline: boolean;
}

interface ISortParsedImportsOptions {
  ast: unknown;
  source: string;
  printWidth: number;
  parser: Parser<unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const getProgram = (ast: unknown): Record<string, unknown> | null => {
  if (!isRecord(ast)) {
    return null;
  }

  if (ast.type === AST_NODE_TYPES.FILE) {
    return isRecord(ast.program) ? ast.program : null;
  }

  return ast;
};

const getRange = (parser: Parser<unknown>, node: unknown): ISourceRange => ({
  start: parser.locStart(node),
  end: parser.locEnd(node),
});

const getComments = (ast: unknown, parser: Parser<unknown>): ISourceRange[] => {
  if (!isRecord(ast) || !Array.isArray(ast.comments)) {
    return [];
  }

  return ast.comments.map((comment: unknown) => getRange(parser, comment));
};

const getImportNodes = (ast: unknown): Record<string, unknown>[] => {
  const program = getProgram(ast);

  if (!program || !Array.isArray(program.body)) {
    throw new Error("Expected a Prettier program with a statement body");
  }

  return program.body
    .filter(isRecord)
    .filter(
      (node) =>
        node.type === AST_NODE_TYPES.IMPORT ||
        node.type === AST_NODE_TYPES.IMPORT_EQUALS,
    );
};

const normalizedLength = (text: string): number =>
  text.replace(/\s+/g, " ").trim().length;

const getNamedSpecifiers = (
  parser: Parser<unknown>,
  node: Record<string, unknown>,
): ISourceRange[] => {
  if (!Array.isArray(node.specifiers)) {
    return [];
  }

  return node.specifiers
    .filter(isRecord)
    .filter((specifier) => specifier.type === AST_NODE_TYPES.NAMED_IMPORT)
    .map((specifier) => getRange(parser, specifier));
};

const sortSpecifierTexts = (
  source: string,
  specifiers: ISourceRange[],
): string[] =>
  specifiers
    .map((specifier) => source.slice(specifier.start, specifier.end))
    .sort(
      (first, second) => normalizedLength(first) - normalizedLength(second),
    );

const expandNamedImports = (
  options: ISortParsedImportsOptions,
  node: Record<string, unknown>,
): string => {
  const { source, parser } = options;
  const range = getRange(parser, node);
  const declaration = source.slice(range.start, range.end);
  const specifiers = getNamedSpecifiers(parser, node);
  const hasMultipleBindings =
    Array.isArray(node.specifiers) && node.specifiers.length > 1;

  if (!hasMultipleBindings || specifiers.length === 0) {
    return declaration;
  }

  const opening = source.slice(range.start, specifiers[0].start).trimEnd();
  const lastEnd = specifiers[specifiers.length - 1].end;
  const closing = source
    .slice(lastEnd, range.end)
    .trimStart()
    .replace(/^,\s*/, "");
  const lines = sortSpecifierTexts(source, specifiers).map(
    (text) => "  " + text,
  );

  return [opening, lines.join(",\n"), closing].join("\n");
};

const sortNamedImports = (
  options: ISortParsedImportsOptions,
  node: Record<string, unknown>,
): string => {
  const { source, parser } = options;
  const range = getRange(parser, node);
  const declaration = source.slice(range.start, range.end);

  if (!declaration.includes("\n")) {
    return expandNamedImports(options, node);
  }

  const specifiers = getNamedSpecifiers(parser, node);

  if (specifiers.length < 2) {
    return declaration;
  }

  const sortedTexts = sortSpecifierTexts(source, specifiers);
  const pieces = specifiers.flatMap((specifier, index) => {
    const previousEnd = specifiers[index - 1]?.end ?? range.start;

    return [source.slice(previousEnd, specifier.start), sortedTexts[index]];
  });

  return (
    pieces.join("") +
    source.slice(specifiers[specifiers.length - 1].end, range.end)
  );
};

const getTrailingCommentEnd = (
  source: string,
  range: ISourceRange,
  comments: ISourceRange[],
): number =>
  comments.reduce((end, comment) => {
    const followsImport = comment.start >= end;
    const sameLine = /^[ \t]*$/.test(source.slice(end, comment.start));

    return followsImport && sameLine ? comment.end : end;
  }, range.end);

const createImportEntry = (
  options: ISortParsedImportsOptions,
  node: Record<string, unknown>,
): IImportEntry => {
  const { source, parser, ast, printWidth } = options;
  const range = getRange(parser, node);
  const comments = getComments(ast, parser);
  const hasInternalComment = comments.some(
    (comment) => comment.start >= range.start && comment.end <= range.end,
  );
  const end = getTrailingCommentEnd(source, range, comments);
  const trailingComment = source.slice(range.end, end);
  const declaration = source.slice(range.start, range.end);
  const flattened = declaration
    .split(/\r?\n/)
    .map((line) => line.trim())
    .join(" ");
  const canFlatten = !hasInternalComment && !/\\\r?\n/.test(declaration);
  const fitsOnOneLine =
    normalizedLength(flattened + trailingComment) <= printWidth;
  const formatDeclaration = (): string => {
    if (hasInternalComment) {
      return declaration;
    }

    if (canFlatten && fitsOnOneLine) {
      return flattened;
    }

    return sortNamedImports(options, node);
  };
  const text = formatDeclaration();
  const multiline = text.includes("\n");
  const lines = text.split("\n");
  const lastLine = lines[lines.length - 1];

  return {
    start: range.start,
    end,
    multiline,
    text: text + trailingComment,
    sortLength: normalizedLength(lastLine + trailingComment),
  };
};

const sortEntries = (entries: IImportEntry[]): string => {
  const sorted = [...entries].sort(
    (first, second) => first.sortLength - second.sortLength,
  );
  const multiline = sorted.filter((entry) => entry.multiline);
  const single = sorted.filter((entry) => !entry.multiline);
  const singleBlock = single.map((entry) => entry.text).join("\n");

  return [...multiline.map((entry) => entry.text), singleBlock]
    .filter(Boolean)
    .join("\n\n");
};

export const sortParsedImports = (
  options: ISortParsedImportsOptions,
): string => {
  const { source, ast } = options;
  const entries = getImportNodes(ast).map((node) =>
    createImportEntry(options, node),
  );

  if (entries.length === 0) {
    return source;
  }

  const prefix = source.slice(0, entries[0].start);
  const sorted = sortEntries(entries);
  const remaining = entries
    .map((entry, index) =>
      source.slice(entry.end, entries[index + 1]?.start ?? source.length),
    )
    .filter((text) => text.trim())
    .join("\n")
    .trimStart();
  const body = remaining ? "\n\n" + remaining : "\n";

  return prefix + sorted + body;
};

export const sortImports = (source: string, printWidth = 80): string => {
  const parser = loadParser("typescript");
  const options = { parser: "typescript", originalText: source };
  const ast: unknown = Reflect.apply(parser.parse, parser, [
    source,
    options,
    options,
  ]);

  return sortParsedImports({ source, printWidth, parser, ast });
};
