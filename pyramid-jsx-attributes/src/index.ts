import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import { sortJsxAttributes } from "./sort-jsx-attributes";
import type { Parser, ParserOptions, Plugin } from "prettier";

const requireFromPlugin = createRequire(__filename);

const isParser = (value: unknown): value is Parser<unknown> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return (
    "astFormat" in value &&
    typeof value.astFormat === "string" &&
    "parse" in value &&
    typeof value.parse === "function" &&
    "locStart" in value &&
    typeof value.locStart === "function" &&
    "locEnd" in value &&
    typeof value.locEnd === "function"
  );
};

const loadParser = (name: string): Parser<unknown> => {
  const language = name === "typescript" ? name : "babel";
  const prettierDirectory = dirname(requireFromPlugin.resolve("prettier"));
  const modernPath = join(prettierDirectory, "plugins", `${language}.js`);
  const legacyPath = join(prettierDirectory, `parser-${language}.js`);
  const pluginPath = existsSync(modernPath) ? modernPath : legacyPath;
  const loaded: unknown = requireFromPlugin(pluginPath);

  if (typeof loaded !== "object" || loaded === null || !("parsers" in loaded)) {
    throw new Error(`Invalid Prettier parser plugin: ${pluginPath}`);
  }

  const parserMap = loaded.parsers;

  if (typeof parserMap !== "object" || parserMap === null) {
    throw new Error(`Missing parsers in ${pluginPath}`);
  }

  const parser: unknown = Reflect.get(parserMap, name);

  if (!isParser(parser)) {
    throw new Error(`Invalid Prettier parser: ${name}`);
  }

  return parser;
};

type TParserCandidate = Parser<unknown> | (() => unknown);

const getParser = (
  plugin: Plugin<unknown> | string | URL,
  name: string,
): TParserCandidate | null => {
  if (typeof plugin !== "object" || !("parsers" in plugin)) {
    return null;
  }

  const candidate: unknown = plugin.parsers?.[name];

  if (typeof candidate === "function") {
    return () => candidate();
  }

  return isParser(candidate) ? candidate : null;
};

const wrapParser = (name: string): Parser<unknown> => {
  const parser = loadParser(name);

  const getPreviousParsers = (
    options: ParserOptions<unknown>,
  ): TParserCandidate[] => {
    const candidates = options.plugins.map((plugin) => getParser(plugin, name));
    const ownIndex = candidates.indexOf(wrapped);

    return candidates
      .slice(0, ownIndex < 0 ? 0 : ownIndex)
      .filter((candidate): candidate is TParserCandidate => candidate !== null);
  };

  const wrapped: Parser<unknown> = {
    ...parser,
    preprocess: (text, options) => {
      const previous = getPreviousParsers(options)
        .filter(isParser)
        .reverse()
        .find((candidate) => typeof candidate.preprocess === "function");
      const preprocessor = previous ?? parser;
      const prepared = preprocessor.preprocess?.(text, options) ?? text;

      return prepared instanceof Promise
        ? prepared.then((source) => sortJsxAttributes(source))
        : sortJsxAttributes(prepared);
    },
    parse: (text, options, legacyOptions?: ParserOptions<unknown>) => {
      // Use the active formatter's parser to match its printer's AST format.
      const candidate =
        getPreviousParsers(legacyOptions ?? options)[0] ?? parser;
      const host = typeof candidate === "function" ? candidate() : candidate;
      const parseWithHost = (hostParser: unknown): unknown => {
        if (!isParser(hostParser)) {
          throw new Error(`Invalid host Prettier parser: ${name}`);
        }

        return Reflect.apply(hostParser.parse, hostParser, [
          text,
          options,
          legacyOptions,
        ]);
      };

      return host instanceof Promise
        ? host.then(parseWithHost)
        : parseWithHost(host);
    },
  };

  return wrapped;
};

export const parsers: Record<string, Parser<unknown>> = {
  babel: wrapParser("babel"),
  "babel-ts": wrapParser("babel-ts"),
  typescript: wrapParser("typescript"),
};

const plugin: Plugin<unknown> = { parsers };

export default plugin;
