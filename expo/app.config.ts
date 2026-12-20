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

      // Workaround for an SDK bug (reported upstream, not fixed here): the
      // @betterrewards/expo Android module declares no compileSdk, which the
      // current expo-autolinking/AGP rejects ("does not specify compileSdk").
      // Expo's own modules get the value from the expo-module-gradle-plugin;
      // the SDK still uses the legacy apply-from plugin. Add the missing line
      // to the installed copy so CNG builds work; a no-op once upstream fixes it.
      const sdkGradlePath = path.join(
        cfg.modRequest.projectRoot,
        "node_modules",
        "@betterrewards",
        "expo",
        "android",
        "build.gradle",
      );
      if (fs.existsSync(sdkGradlePath)) {
        const gradle = fs.readFileSync(sdkGradlePath, "utf8");
        if (gradle.includes("installreferrer") && !/compileSdk/.test(gradle)) {
          const patched = gradle.replace(
            'namespace "network.betterrewards.expo"',
            'namespace "network.betterrewards.expo"\n  compileSdk rootProject.ext.compileSdkVersion',
          );
          if (patched !== gradle) {
            fs.writeFileSync(sdkGradlePath, patched);
            console.warn(
              "[br-sample] patched @betterrewards/expo android/build.gradle: added compileSdk (SDK bug workaround)",
            );
          }
        }
      }

      // Sample testability: Maestro's wake-up step sends KEYCODE_MENU, which
      // opens the React Native dev menu over the debug screen and hides it
      // from the flows. Consume MENU in MainActivity so the sheet never opens.
      const mainActivityPath = path.join(
        projectRoot,
        "app",
        "src",
        "main",
        "java",
        "network",
        "betterrewards",
        "sample",
        "expo",
        "MainActivity.kt",
      );
      if (fs.existsSync(mainActivityPath)) {
        let activity = fs.readFileSync(mainActivityPath, "utf8");
        if (!activity.includes("dispatchKeyEvent")) {
          activity = activity.replace(
            "import android.os.Bundle",
            "import android.os.Bundle\nimport android.view.KeyEvent",
          );
          // The dev-menu detector wraps the window callback, which runs
          // before Activity.dispatchKeyEvent, so also consume MENU at the
          // DecorView key listener (first in the dispatch chain).
          activity = activity.replace(
            "super.onCreate(null)",
            [
              "super.onCreate(null)",
              "    window.decorView.setOnKeyListener { _, keyCode, _ ->",
              "      keyCode == KeyEvent.KEYCODE_MENU",
              "    }",
            ].join("\n"),
          );
          const override = [
            "",
            "  // Consume MENU so Maestro's wake-up keyevent cannot open the RN dev menu.",
            "  // The dev-menu detector consumes MENU in its InterceptingWindowCallback",
            "  // before Activity.dispatchKeyEvent, so wrap the window callback here",
            "  // (onAttachedToWindow runs after the detector installs its wrapper).",
            "  override fun dispatchKeyEvent(event: KeyEvent): Boolean {",
            "    if (event.keyCode == KeyEvent.KEYCODE_MENU) return true",
            "    return super.dispatchKeyEvent(event)",
            "  }",
            "",
            "  override fun onAttachedToWindow() {",
            "    super.onAttachedToWindow()",
            "    val wrappedCallback = window.callback",
            "    window.callback = object : android.view.Window.Callback by wrappedCallback {",
            "      override fun dispatchKeyEvent(event: KeyEvent?): Boolean {",
            "        if (event?.keyCode == KeyEvent.KEYCODE_MENU) return true",
            "        return wrappedCallback.dispatchKeyEvent(event)",
            "      }",
            "    }",
            "  }",
            "",
          ].join("\n");
          const closeIdx = activity.lastIndexOf("}");
          activity = activity.slice(0, closeIdx) + override + activity.slice(closeIdx);
          fs.writeFileSync(mainActivityPath, activity);
          console.warn("[br-sample] patched MainActivity.kt: consume KEYCODE_MENU (dev-menu fix)");
        }
      }
      return cfg;
    },
  ]);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const port = process.env.BR_INSTANCE_PORT ?? "3510";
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
