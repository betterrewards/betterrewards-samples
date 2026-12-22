import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  // Your own app's bundle id, as created in App Store Connect. The default
  // matches the product id in .env.example; use your own app's id instead.
  const bundleId = process.env.APP_STORE_BUNDLE_ID ?? "network.betterrewards.sample.expo";
  // The local instance from `npm run instance`.
  const instanceUrl = process.env.BR_INSTANCE_URL ?? "http://localhost:3520";
  // Only if your instance has a short-link domain (its TRACKING_DOMAIN).
  const trackingDomain = process.env.BR_TRACKING_DOMAIN || undefined;

  return {
    ...config,
    name: "BR Sample",
    slug: "betterrewards-sample-app-store",
    scheme: "brsample",
    version: "1.0.0",
    orientation: "portrait",
    userInterfaceStyle: "automatic",
    icon: "./assets/icon.png",
    assetBundlePatterns: ["**/*"],
    platforms: ["ios"],
    ios: {
      bundleIdentifier: bundleId,
      supportsTablet: true,
      icon: "./assets/icon.png",
      entitlements: {
        // Unsigned simulator builds have no team prefix; without an explicit
        // access group expo-secure-store fails with a Keychain parameter
        // error. The simulator accepts the bundle-id-scoped group.
        "keychain-access-groups": [`$(AppIdentifierPrefix)${bundleId}`],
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
        },
      ],
    ],
  };
};
