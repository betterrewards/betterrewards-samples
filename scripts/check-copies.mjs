// Fails when files that must stay identical differ between samples (CONTRIBUTING.md, rule 4).
//
//   node scripts/check-copies.mjs
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GROUPS = [
  {
    samples: [
      "nextjs-stripe",
      "nextjs-paddle",
      "nextjs-polar",
      "nextjs-creem",
      "nextjs-dodo-payments",
      "nextjs-waffo-pancake",
    ],
    files: [
      "app/success/page.tsx",
      "app/referral-status.tsx",
      "app/globals.css",
      "tsconfig.json",
      "next.config.ts",
      ".gitignore",
    ],
  },
  {
    samples: ["expo-revenuecat", "expo-app-store", "expo-google-play"],
    files: [
      "app/+native-intent.tsx",
      "components/partner-code.tsx",
      "components/start-over.tsx",
      "components/ui.tsx",
      "lib/session.tsx",
      "babel.config.js",
      "tsconfig.json",
      ".gitignore",
    ],
  },
];

const problems = [];
for (const { samples, files } of GROUPS) {
  const [reference, ...others] = samples;
  for (const file of files) {
    const expected = readFileSync(join(ROOT, reference, file));
    for (const sample of others) {
      const path = join(ROOT, sample, file);
      if (!existsSync(path)) problems.push(`${sample}/${file} is missing`);
      else if (!readFileSync(path).equals(expected))
        problems.push(`${sample}/${file} differs from ${reference}/${file}`);
    }
  }
}

if (problems.length > 0) {
  console.error(["Copies that must stay identical differ:", ...problems].join("\n  "));
  process.exit(1);
}
console.log(GROUPS.map((g) => `${g.files.length} files match in ${g.samples.length} samples`).join("\n"));
