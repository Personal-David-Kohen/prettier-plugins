"use strict";

const assert = require("node:assert/strict");
const prettier = require("prettier");
const prettierV2 = require("prettier-v2");
const plugin = require("../dist");
const importPlugin = require("../../pyramid-imports/dist");
const interfacePlugin = require("../../pyramid-interface-keys/dist");

const optionalChain =
  "const selected = items.find((item) => item?.value?.includes?.(query));";

const verifyFormatterCompatibility = async () => {
  const pluginPaths = [
    require.resolve("../../pyramid-imports/dist"),
    require.resolve("../../pyramid-interface-keys/dist"),
    require.resolve("../dist"),
    require.resolve("../../pyramid-object-keys/dist"),
  ];

  for (const formatter of [prettierV2, prettier]) {
    for (const parser of ["typescript", "babel-ts"]) {
      for (const pluginPath of pluginPaths) {
        const options = { parser, plugins: [pluginPath] };
        assert.equal(
          await formatter.format(optionalChain, options),
          await formatter.format(optionalChain, { parser }),
        );
      }

      const options = { parser, plugins: pluginPaths, printWidth: 40 };
      const input = [
        'import { longerName } from "./long-module";',
        'import { x } from "x";',
        "interface Props { longestProperty: string; id: number; }",
        'const view = <Button veryLongProperty={value} id="save" disabled />;',
        "const config = {\n  longerProperty: true,\n  id: 1,\n};",
        optionalChain,
      ].join("\n");
      const result = await formatter.format(input, options);

      assert.match(
        result,
        /^import \{ x \} from "x";\nimport \{ longerName \}/,
      );
      assert.match(
        result,
        /interface Props \{\n  id: number;\n  longestProperty/,
      );
      assert.match(
        result,
        /<Button\n    disabled\n    id="save"\n    veryLongProperty/,
      );
      assert.match(
        result,
        /const config = \{\s*id: 1,\s*longerProperty: true,?\s*\}/,
      );
      assert.match(result, /item\?\.value\?\.includes\?\.\(query\)/);
      assert.equal(await formatter.format(result, options), result);

      const genericSource = [
        "#!/usr/bin/env node",
        "import {",
        "  loadCachedBrainSnapshot,",
        "  type BrainSnapshot,",
        "  type CommandRunner",
        '} from "./snapshot-cache.js";',
        "interface SnapshotView {",
        "  readonly index: ReadonlyMap<string, { readonly deprecated: boolean }>;",
        "  readonly commit: string;",
        "  metadata: Record<string, unknown>;",
        "}",
        "const run = (): Promise<void> => Promise.resolve();",
      ].join("\n");
      const combinedOptions = {
        parser,
        plugins: pluginPaths.slice(0, 2),
        printWidth: 80,
        trailingComma: "none",
      };
      const firstPass = await formatter.format(genericSource, combinedOptions);
      const secondPass = await formatter.format(firstPass, combinedOptions);
      assert.ok(firstPass.startsWith("#!/usr/bin/env node\n"));
      assert.match(
        firstPass,
        /ReadonlyMap<string, \{ readonly deprecated: boolean \}>/,
      );
      assert.match(firstPass, /Record<string, unknown>/);
      assert.match(firstPass, /\(\): Promise<void>/);
      assert.equal(secondPass, firstPass);
    }
  }
};

async function main() {
  const result = await prettier.format(
    `const view = <Button veryLongProperty={value} id="save" disabled />;`,
    {
      parser: "typescript",
      plugins: [plugin],
      printWidth: 40,
    },
  );
  assert.equal(
    result,
    `const view = (\n  <Button\n    disabled\n    id="save"\n    veryLongProperty={value}\n  />\n);\n`,
  );

  const combined = await prettier.format(
    `import { longerName } from "./long-module";\nimport { x } from "x";\ninterface Props { longestProperty: string; id: number; }\nconst view = <Button veryLongProperty={value} id="save" disabled />;`,
    {
      parser: "typescript",
      plugins: [importPlugin, interfacePlugin, plugin],
      printWidth: 40,
    },
  );
  assert.match(combined, /^import \{ x \} from "x";\nimport \{ longerName \}/);
  assert.match(
    combined,
    /interface Props \{\n  id: number;\n  longestProperty/,
  );
  assert.match(
    combined,
    /<Button\n    disabled\n    id="save"\n    veryLongProperty/,
  );
  assert.equal(
    await prettier.format(combined, {
      parser: "typescript",
      plugins: [importPlugin, interfacePlugin, plugin],
      printWidth: 40,
    }),
    combined,
  );
  await verifyFormatterCompatibility();
  console.log("JSX-attribute integration test passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
