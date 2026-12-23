import { existsSync } from "node:fs";
import type { Parser } from "prettier";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const requireFromPlugin = createRequire(__filename);

export const isParser = (value: unknown): value is Parser<unknown> => {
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

export const loadParser = (name: string): Parser<unknown> => {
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
