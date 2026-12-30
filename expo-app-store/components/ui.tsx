import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}: </Text>
      {children}
    </View>
  );
}

export function Button({
  testID,
  label,
  onPress,
  disabled,
}: {
  testID: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      style={[styles.button, disabled && { opacity: 0.4 }]}
      onPress={onPress}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 48,
    gap: 10,
    backgroundColor: "#ffffff",
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    marginBottom: 4,
  },
  section: {
    fontSize: 17,
    fontWeight: "700",
    marginTop: 18,
    marginBottom: 2,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  label: {
    fontSize: 14,
    color: "#444444",
  },
  value: {
    fontSize: 14,
    flexShrink: 1,
  },
  regularPrice: {
    fontSize: 14,
    color: "#777777",
    textDecorationLine: "line-through",
    marginRight: 6,
  },
  error: {
    fontSize: 14,
    color: "#b3261e",
  },
  input: {
    borderWidth: 1,
    borderColor: "#999999",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 44,
    backgroundColor: "#ffffff",
  },
  button: {
    backgroundColor: "#1a5fb4",
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  pasteButton: {
    height: 44,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },
});
