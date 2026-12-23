import { sortParsedImports } from "./sort-imports";
import { isParser, loadParser } from "./prettier-parser";
import type { Parser, ParserOptions, Plugin } from "prettier";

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

  const withHostParser = <T>(
    options: ParserOptions<unknown>,
    run: (hostParser: Parser<unknown>) => T | Promise<T>,
  ): T | Promise<T> => {
    const candidate = getPreviousParsers(options)[0] ?? parser;
    const host = typeof candidate === "function" ? candidate() : candidate;
    const runWithHost = (hostParser: unknown): T | Promise<T> => {
      if (!isParser(hostParser)) {
        throw new Error(`Invalid host Prettier parser: ${name}`);
      }

      return run(hostParser);
    };

    return host instanceof Promise ? host.then(runWithHost) : runWithHost(host);
  };

  const sortSource = (
    source: string,
    options: ParserOptions<unknown>,
  ): string | Promise<string> =>
    withHostParser(options, (hostParser) => {
      const parseOptions = { ...options, originalText: source };
      const ast: unknown = Reflect.apply(hostParser.parse, hostParser, [
        source,
        parseOptions,
        parseOptions,
      ]);
      const sort = (parsedAst: unknown): string =>
        sortParsedImports({
          source,
          ast: parsedAst,
          parser: hostParser,
          printWidth: options.printWidth ?? 80,
        });

      return ast instanceof Promise ? ast.then(sort) : sort(ast);
    });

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
        ? prepared.then((source) => sortSource(source, options))
        : sortSource(prepared, options);
    },
    parse: (text, options, legacyOptions?: ParserOptions<unknown>) => {
      // Use the active formatter's parser to match its printer's AST format.
      return withHostParser(legacyOptions ?? options, (hostParser) =>
        Reflect.apply(hostParser.parse, hostParser, [
          text,
          options,
          legacyOptions,
        ]),
      );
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
