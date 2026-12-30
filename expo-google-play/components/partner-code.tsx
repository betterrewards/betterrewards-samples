import { Text, TextInput } from "react-native";
import { ClipboardPasteButton, isPasteButtonAvailable } from "expo-clipboard";
import { usePartnerCode, type PartnerCodeError } from "@betterrewards/expo";
import { Button, Row, styles } from "./ui";

const ERRORS: Record<PartnerCodeError, string> = {
  unknown_code: "We don't know this code. Check it and try again.",
  try_again: "That didn't work. Check your connection and try again.",
};

/**
 * The partner's code, before the purchase. `usePartnerCode` holds the text, applies it and says who
 * the partner is, also when a link already told. On an iPhone it first tries the partner's link the
 * user copied on the way to the App Store.
 */
export function PartnerCode() {
  const { code, setCode, apply, applying, error, partner } = usePartnerCode();

  if (partner) {
    return (
      <Row label="Referred by">
        <Text testID="referral-partner" style={styles.value}>
          {partner}
        </Text>
      </Row>
    );
  }
  return (
    <>
      <TextInput
        testID="code-input"
        style={styles.input}
        value={code}
        onChangeText={setCode}
        onSubmitEditing={() => void apply()}
        // No maxLength: people also paste the partner's link here.
        placeholder="Partner code (e.g. alice)"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
      />
      {code === "" && isPasteButtonAvailable ? (
        // iPhone: the system's own button, which pastes without asking for permission.
        <ClipboardPasteButton
          acceptedContentTypes={["plain-text"]}
          onPress={(data) => data.type === "text" && void apply(data.text)}
          style={styles.pasteButton}
        />
      ) : (
        <Button
          testID="apply-code-button"
          label="Apply"
          disabled={applying || code.trim() === ""}
          onPress={() => void apply()}
        />
      )}
      {error && (
        <Text testID="code-error" style={styles.error}>
          {ERRORS[error]}
        </Text>
      )}
    </>
  );
}
