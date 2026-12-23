"use strict";

const assert = require("node:assert/strict");
const prettier = require("prettier");
const plugin = require("../dist");

async function main() {
  const result = await prettier.format(
    `interface Props { longestProperty: string; id: number; name?: string; }`,
    {
      parser: "typescript",
      plugins: [plugin],
    },
  );
  assert.equal(
    result,
    `interface Props {\n  id: number;\n  name?: string;\n  longestProperty: string;\n}\n`,
  );
  assert.equal(
    await prettier.format(result, {
      parser: "typescript",
      plugins: [plugin],
    }),
    result,
  );
  const uploadTarget = `export interface IUploadTarget {
  url: string;
  method: 'PUT';
  expiresAt: string;
  headers: Record<string, string>;
}`;
  const formattedUploadTarget = await prettier.format(uploadTarget, {
    parser: "typescript",
    singleQuote: true,
    trailingComma: "all",
    plugins: [plugin],
  });
  assert.equal(formattedUploadTarget, `${uploadTarget}\n`);
  assert.equal(
    await prettier.format(formattedUploadTarget, {
      parser: "typescript",
      singleQuote: true,
      trailingComma: "all",
      plugins: [plugin],
    }),
    formattedUploadTarget,
  );

  const genericMembers = `export interface BranchPlan {
  reviewers: string[];
  /** Path -> exact bytes, sorted by path. */
  files: Map<string, string | Buffer>;
  title: string;
  kind: "gateA" | "repo";
}

export interface SnapshotView {
  readonly index: ReadonlyMap<string, { readonly deprecated: boolean }>;
  readonly commit: string;
}
`;
  const sortedGenericMembers = `export interface BranchPlan {
  title: string;
  reviewers: string[];
  kind: "gateA" | "repo";
  /** Path -> exact bytes, sorted by path. */
  files: Map<string, string | Buffer>;
}

export interface SnapshotView {
  readonly commit: string;
  readonly index: ReadonlyMap<string, { readonly deprecated: boolean }>;
}
`;
  const options = { parser: "typescript", plugins: [plugin] };
  const formattedGenericMembers = await prettier.format(
    genericMembers,
    options,
  );
  assert.equal(formattedGenericMembers, sortedGenericMembers);
  assert.equal(
    await prettier.format(formattedGenericMembers, options),
    formattedGenericMembers,
  );

  const inline =
    "interface Inline { properties: Record<string, unknown>; id: string; onDone: () => Promise<void> }";
  const formattedInline = await prettier.format(inline, options);
  assert.equal(
    formattedInline,
    `interface Inline {
  id: string;
  onDone: () => Promise<void>;
  properties: Record<string, unknown>;
}
`,
  );
  assert.equal(
    await prettier.format(formattedInline, options),
    formattedInline,
  );
  console.log("interface-key integration test passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
