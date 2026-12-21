// Fails when the files that must stay identical differ between the five web samples.
// The list is from CONTRIBUTING.md ("Copies that must stay identical").
//
//   node _internal/tests/check-copies.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SAMPLES = ["nextjs-stripe", "nextjs-paddle", "nextjs-polar", "nextjs-creem", "nextjs-dodo-payments"];
const IDENTICAL = [
  "app/success/page.tsx",
  "app/referral-status.tsx",
  "app/globals.css",
  "tsconfig.json",
  "next.config.ts",
  ".gitignore",
];

const problems = [];
for (const file of IDENTICAL) {
  const reference = SAMPLES[0];
  let expected;
  try {
    expected = readFileSync(join(ROOT, reference, file));
  } catch {
    problems.push(`${reference}/${file} is missing`);
    continue;
  }
  for (const sample of SAMPLES.slice(1)) {
    let actual;
    try {
      actual = readFileSync(join(ROOT, sample, file));
    } catch {
      problems.push(`${sample}/${file} is missing (it must match ${reference}/${file})`);
      continue;
    }
    if (!actual.equals(expected)) {
      problems.push(`${sample}/${file} differs from ${reference}/${file}`);
    }
  }
}

if (problems.length > 0) {
  console.error("Copies that must stay identical differ:");
  for (const problem of problems) console.error(`  ${problem}`);
  console.error("Copy the file from the first sample above to the others, or revert the change.");
  process.exit(1);
}

console.log(
  `All ${IDENTICAL.length} identical files match across ${SAMPLES.length} samples: ${IDENTICAL.join(", ")}`,
);
