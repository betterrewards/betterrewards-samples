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
  const port = process.env.BR_INSTANCE_PORT ?? "3520";
  // Android emulator reaches the host instance at 10.0.2.2; the run scripts set
  // BR_INSTANCE_URL per platform. Default (iOS simulator / host) is localhost.
  const instanceUrl = process.env.BR_INSTANCE_URL ?? `http://localhost:${port}`;
  const trackingDomain = process.env.BR_TRACKING_DOMAIN ?? "go.example.test";

  return {
    ...config,
    name: "BR Sample",
    slug: "betterrewards-sample-expo",
    scheme: "brsample",
    version: "1.0.0",
    orientation: "portrait",
    userInterfaceStyle: "automatic",
    icon: "./assets/icon.png",
    assetBundlePatterns: ["**/*"],
    ios: {
      bundleIdentifier: "network.betterrewards.sample.expo",
      supportsTablet: true,
      icon: "./assets/icon.png",
      entitlements: {
        // Unsigned simulator builds have no team prefix; without an explicit
        // access group expo-secure-store fails with a Keychain parameter
        // error. The simulator accepts the bundle-id-scoped group.
        "keychain-access-groups": ["$(AppIdentifierPrefix)network.betterrewards.sample.expo"],
      },
    },
    android: {
      package: "network.betterrewards.sample.expo",
      adaptiveIcon: {
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundColor: "#ffffff",
      },
    },
    web: {
      favicon: "./assets/favicon.png",
    },
    experiments: {
      typedRoutes: false,
    },
    plugins: [
      "expo-router",
      "expo-secure-store",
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
    extra: {
      ...config.extra,
      brSample: {
        instancePort: port,
        trackingDomain,
      },
    },
  };
};
