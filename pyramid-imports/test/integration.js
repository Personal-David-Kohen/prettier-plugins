"use strict";

const assert = require("node:assert/strict");
const prettier = require("prettier");
const plugin = require("../dist/index");

const input = `import { Component, createSignal, onMount, Show } from "solid-js";
import { useParams, useNavigate } from "@solidjs/router";
import { isAxiosError } from "axios";
import { useScopedI18n } from "../../i18n";
import enBusiness from "./i18n/en";
import heBusiness from "./i18n/he";

const scopedDicts = { en: enBusiness, he: heBusiness };
import styles from "./EditBusinessPage.module.css";
import { businessService } from "../../services/business/business.service";
import { categoriesService } from "../../services/categories/categories.service";
import { showAlert } from "../../store/alert.store";
import { PhoneType } from "../../interfaces/business.interface";

import BusinessDetailsSection from "../../components/business/BusinessDetailsSection";
import ContactListSection from "../../components/business/ContactListSection";
import CategorySelectionSection from "../../components/business/CategorySelectionSection";
import AreaSelectionSection from "../../components/business/AreaSelectionSection";

import ContactModal from "./register/components/ContactModal";
import SearchModal, { SearchItem } from "./register/components/SearchModal";
import NestedSearchModal, {
  NestedItem,
} from "./register/components/NestedSearchModal";
import PendingBanner from "../../components/business/PendingBanner";
import { BusinessStatus } from "../../interfaces/business.interface";
import Icon from "../../components/common/Icon/Icon";
`;

async function main() {
  const result = await prettier.format(input, {
    parser: "typescript",
    plugins: [plugin],
    // Keep prettier from changing line lengths (so our test stays stable)
    printWidth: 120,
    semi: true,
    singleQuote: false,
  });

  console.log("=== PRETTIER OUTPUT ===");
  console.log(result);
  const secondPass = await prettier.format(result, {
    parser: "typescript",
    plugins: [plugin],
    printWidth: 120,
    semi: true,
    singleQuote: false,
  });
  if (secondPass !== result) {
    throw new Error("import formatting did not converge in one pass");
  }

  const source = [
    "#!/usr/bin/env node",
    'import fs from "node:fs";',
    "import {",
    "  loadCachedBrainSnapshot,",
    "  refreshBrainSnapshot,",
    "  type BrainSnapshot,",
    "  type CommandRunner",
    '} from "./snapshot-cache.js";',
    "",
    "const run = (): Promise<void> => Promise.resolve();",
    "const data: Record<string, unknown> = {};",
    "const example = `",
    'import { pretend } from "./example";',
    "const value: Promise<void> = Promise.resolve();",
    "`;",
    "",
  ].join("\n");
  for (const parser of ["typescript", "babel-ts"]) {
    const options = {
      parser,
      plugins: [plugin],
      printWidth: 40,
      trailingComma: "none",
    };
    const formatted = await prettier.format(source, options);
    assert.ok(formatted.startsWith("#!/usr/bin/env node\n"));
    assert.match(
      formatted,
      /import \{\n  type BrainSnapshot,\n  type CommandRunner,\n  refreshBrainSnapshot,\n  loadCachedBrainSnapshot\n\} from "\.\/snapshot-cache\.js";/,
    );
    assert.match(formatted, /\(\): Promise<void>/);
    assert.match(formatted, /Record<string, unknown>/);
    assert.ok(
      formatted.includes(
        'import { pretend } from "./example";\nconst value: Promise<void> = Promise.resolve();',
      ),
    );
    assert.equal(await prettier.format(formatted, options), formatted);

    const longSingleLine =
      'import { loadCachedBrainSnapshot, refreshBrainSnapshot, type BrainSnapshot, type CommandRunner } from "./snapshot-cache.js";\nimport fs from "node:fs";\n';
    const wrapped = await prettier.format(longSingleLine, options);
    assert.match(
      wrapped,
      /^import \{\n  type BrainSnapshot,\n  type CommandRunner,/,
    );
    assert.equal(await prettier.format(wrapped, options), wrapped);
  }
  console.log(
    "✓ Integration test passed — prettier ran with plugin successfully",
  );
}

main().catch((err) => {
  console.error("Integration test failed:", err);
  process.exit(1);
});
