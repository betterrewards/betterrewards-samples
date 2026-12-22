import { withDangerousMod } from "expo/config-plugins";
import type { ConfigContext, ExpoConfig } from "expo/config";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * Local-dev only: let the *debug* Android build reach the plain-HTTP local instance
 * (and Metro). The cleartext config lives in the debug source set
 * (`src/debug/res/xml/network_security_config.xml`, merged through a debug
 * `AndroidManifest.xml`), so release/preview builds never see it and stay
 * HTTPS-only by the platform default.
 */
function withLocalDebugCleartext(config: ExpoConfig): ExpoConfig {
  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const projectRoot = cfg.modRequest.platformProjectRoot;
      const debugDir = path.join(projectRoot, "app", "src", "debug");
      const resXmlDir = path.join(debugDir, "res", "xml");
      fs.mkdirSync(resXmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(resXmlDir, "network_security_config.xml"),
        [
          '<?xml version="1.0" encoding="utf-8"?>',
          "<network-security-config>",
          '  <base-config cleartextTrafficPermitted="true" />',
          "</network-security-config>",
          "",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(debugDir, "AndroidManifest.xml"),
        [
          '<?xml version="1.0" encoding="utf-8"?>',
          '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
          '    <application android:networkSecurityConfig="@xml/network_security_config" />',
          "</manifest>",
          "",
        ].join("\n"),
      );
      return cfg;
    },
  ]);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  // Your own app's package name, as created in Play Console. The default
  // matches the product id in .env.example; use your own app's name instead.
  const packageName =
    process.env.GOOGLE_PLAY_PACKAGE_NAME ?? "network.betterrewards.sample.expo";
  // The local instance from `npm run instance`. On the Android emulator
  // 10.0.2.2 is the computer as seen from the emulator, so the default
  // points there; set BR_INSTANCE_URL to reach a real device or your host
  // instance over HTTPS.
  const instanceUrl = process.env.BR_INSTANCE_URL ?? "http://10.0.2.2:3520";
  // Only if your instance has a short-link domain (its TRACKING_DOMAIN).
  const trackingDomain = process.env.BR_TRACKING_DOMAIN || undefined;

  return {
    ...config,
    name: "BR Sample",
    slug: "betterrewards-sample-google-play",
    scheme: "brsample",
    version: "1.0.0",
    orientation: "portrait",
    userInterfaceStyle: "automatic",
    icon: "./assets/icon.png",
    assetBundlePatterns: ["**/*"],
    platforms: ["android"],
    android: {
      package: packageName,
      adaptiveIcon: {
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundColor: "#ffffff",
      },
    },
    experiments: {
      typedRoutes: false,
    },
    plugins: [
      "expo-router",
      "expo-secure-store",
      "expo-iap",
      [
        "@betterrewards/expo",
        {
          instanceUrl,
          trackingDomain,
          androidInstallReferrer: true,
        },
      ],
      // Local plugin function (not a package name); Expo accepts function plugins.
      withLocalDebugCleartext as never,
    ],
  };
};
