#!/usr/bin/env node
// Runs `expo prebuild --clean --no-install` in place, asserts the native
// configuration the BetterRewards config plugin is supposed to generate,
// then removes the generated ios/ and android/ folders (KEEP_NATIVE=1 keeps
// them). Exits non-zero on the first missed assertion. No device needed.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const expoDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const trackingDomain = process.env.BR_TRACKING_DOMAIN ?? "go.example.test";
const port = process.env.BR_INSTANCE_PORT ?? "3520";
const instanceUrl = process.env.BR_INSTANCE_URL ?? `http://localhost:${port}`;
const keepNative = process.env.KEEP_NATIVE === "1";

const failures = [];
function check(label, ok) {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
}

function walk(dir, suffix, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, suffix, out);
    else if (full.endsWith(suffix)) out.push(full);
  }
  return out;
}

try {
  console.log(`== expo prebuild (${instanceUrl}, tracking ${trackingDomain})`);
  execFileSync("npx", ["expo", "prebuild", "--clean", "--no-install", "--platform", "all"], {
    cwd: expoDir,
    stdio: "inherit",
    env: { ...process.env, BR_INSTANCE_URL: instanceUrl, BR_TRACKING_DOMAIN: trackingDomain },
  });

  // iOS entitlements carry the tracking domain as an associated domain.
  const entitlements = walk(join(expoDir, "ios"), ".entitlements");
  const entitlementText = entitlements.map((file) => readFileSync(file, "utf8")).join("\n");
  check(
    `ios entitlements contain applinks:${trackingDomain} (${entitlements.length} file(s))`,
    entitlementText.includes(`applinks:${trackingDomain}`),
  );

  // Android manifest: autoVerify https intent-filter for the tracking domain,
  // plus the custom brsample scheme.
  const manifestPath = join(expoDir, "android", "app", "src", "main", "AndroidManifest.xml");
  const manifest = existsSync(manifestPath) ? readFileSync(manifestPath, "utf8") : "";
  const intentFilters = manifest.match(/<intent-filter[\s\S]*?<\/intent-filter>/g) ?? [];
  const appLinkFilter = intentFilters.find(
    (filter) =>
      filter.includes('android:autoVerify="true"') &&
      filter.includes('android:scheme="https"') &&
      filter.includes(`android:host="${trackingDomain}"`),
  );
  check(
    `AndroidManifest has autoVerify https filter for ${trackingDomain}`,
    Boolean(appLinkFilter),
  );
  check('AndroidManifest has the brsample scheme', manifest.includes('android:scheme="brsample"'));

  // Play Install Referrer: the SDK module (linked via autolinking) declares the
  // dependency in its own android/build.gradle.
  const sdkGradlePath = join(expoDir, "node_modules", "@betterrewards", "expo", "android", "build.gradle");
  const sdkGradle = existsSync(sdkGradlePath) ? readFileSync(sdkGradlePath, "utf8") : "";
  check(
    "Android build includes the Play Install Referrer dependency",
    sdkGradle.includes("com.android.installreferrer:installreferrer"),
  );
  const settingsGradle = readFileSync(join(expoDir, "android", "settings.gradle"), "utf8");
  check(
    "android/settings.gradle opts into Expo autolinking (links the SDK module)",
    /expo-autolinking-settings/.test(settingsGradle) && /useExpoModules\(\)/.test(settingsGradle),
  );
} catch (error) {
  failures.push(`prebuild/assertions threw: ${error.message}`);
} finally {
  if (!keepNative) {
    rmSync(join(expoDir, "ios"), { recursive: true, force: true });
    rmSync(join(expoDir, "android"), { recursive: true, force: true });
    console.log("== removed generated ios/ and android/ (KEEP_NATIVE=1 keeps them)");
  }
}

if (failures.length > 0) {
  console.error(`\ncheck-prebuild failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\ncheck-prebuild: all assertions passed");
