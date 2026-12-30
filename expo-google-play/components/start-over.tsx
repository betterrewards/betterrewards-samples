import { useBetterRewards } from "@betterrewards/expo";
import { useSession } from "../lib/session";
import { Button } from "./ui";

/**
 * Only for trying this sample again with another partner: forgets the user and the referral. A real
 * app needs no such button. After a sign-out the SDK keeps the referral for that user, and drops it
 * when somebody else signs in.
 */
export function StartOver() {
  const { clearAttribution } = useBetterRewards();
  const { signOut } = useSession();
  return (
    <Button
      testID="start-over-button"
      label="Start over"
      onPress={() => {
        signOut();
        void clearAttribution();
      }}
    />
  );
}
