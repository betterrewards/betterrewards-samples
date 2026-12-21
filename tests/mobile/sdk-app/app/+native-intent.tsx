import Constants from "expo-constants";
import { isReferralLink } from "@betterrewards/expo";

type PluginExtra = { linkDomains?: string[] };

const extra = Constants.expoConfig?.extra?.betterrewards as PluginExtra | undefined;
const trackingDomains: string[] = extra?.linkDomains ?? ["go.example.test"];

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // The provider captures the referral; open the app where it normally starts
  // instead of looking for a screen named after the partner code.
  return isReferralLink(path, trackingDomains) ? "/" : path;
}
