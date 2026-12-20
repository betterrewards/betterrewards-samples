import { useCallback, useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Clipboard from "expo-clipboard";
import { readPluginConfig, useBetterRewards } from "@betterrewards/expo";
import type { PurchaseAttribution } from "@betterrewards/expo";

const USER_ID_KEY = "br-sample-user-id";

function randomUuid(): string {
  try {
    const cryptoObject = globalThis.crypto as Crypto | undefined;
    if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
      return cryptoObject.randomUUID();
    }
  } catch {
    // Some Hermes builds expose crypto.randomUUID but throw when called.
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function discountText(
  discount: { percentOff: number; duration: string; months: number | null } | null,
): string {
  if (!discount) return "none";
  return `${discount.percentOff}% ${discount.duration}${
    discount.months ? ` for ${discount.months}mo` : ""
  }`;
}

export default function DebugScreen() {
  const {
    client,
    clickId,
    referral,
    ready,
    applyCode,
    identify,
    clearAttribution,
    reportConversion,
    getPurchaseAttribution,
    refresh,
  } = useBetterRewards();

  const [instanceUrl] = useState(() => readPluginConfig()?.instanceUrl ?? "none");
  const [userId, setUserId] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [applyResult, setApplyResult] = useState("none");
  const [identifyResult, setIdentifyResult] = useState("none");

  const [productId, setProductId] = useState("prod_sample");
  const [offerId, setOfferId] = useState("none");
  const [appleToken, setAppleToken] = useState("none");
  const [googleObfuscatedId, setGoogleObfuscatedId] = useState("none");
  const [purchaseSummary, setPurchaseSummary] = useState("none");

  const [conversionId, setConversionId] = useState("");
  const [conversionResult, setConversionResult] = useState("none");

  const [referrer, setReferrer] = useState("");
  const [referrerResult, setReferrerResult] = useState("none");

  const [refreshResult, setRefreshResult] = useState("none");
  const [retryResult, setRetryResult] = useState("none");

  const reloadUserId = useCallback(async () => {
    const stored = await SecureStore.getItemAsync(USER_ID_KEY).catch(() => null);
    setUserId(stored);
    return stored;
  }, []);

  useEffect(() => {
    void reloadUserId();
  }, [reloadUserId]);

  const onNewUser = useCallback(async () => {
    const id = randomUuid();
    setUserId(id);
    try {
      await SecureStore.setItemAsync(USER_ID_KEY, id);
    } catch (error) {
      setIdentifyResult(
        JSON.stringify({ ok: false, reason: "secure_store_write_failed", error: String(error) }),
      );
    }
  }, []);

  const onIdentify = useCallback(
    async (signup: boolean) => {
      const current = userId ?? (await reloadUserId());
      if (!current) {
        setIdentifyResult(JSON.stringify({ ok: false, reason: "no_user" }));
        return;
      }
      const result = signup ? await identify(current, { signup: true }) : await identify(current);
      setIdentifyResult(JSON.stringify(result));
    },
    [identify, reloadUserId, userId],
  );

  const onSignOut = useCallback(async () => {
    await clearAttribution();
    await SecureStore.deleteItemAsync(USER_ID_KEY).catch(() => undefined);
    setUserId(null);
    setIdentifyResult("none");
    setApplyResult("none");
    setOfferId("none");
    setAppleToken("none");
    setGoogleObfuscatedId("none");
    setPurchaseSummary("none");
    setConversionResult("none");
    setReferrerResult("none");
  }, [clearAttribution]);

  const onApplyCode = useCallback(async () => {
    const current = userId ?? (await reloadUserId());
    const result = await applyCode(
      code.trim(),
      current ? { userId: current } : undefined,
    );
    setApplyResult(result.ok ? `ok ${result.attributionId} bound=${result.bound}` : result.reason);
  }, [applyCode, code, reloadUserId, userId]);

  const onPasteCode = useCallback(async () => {
    const text = await Clipboard.getStringAsync().catch(() => "");
    if (text) setCode(text.trim());
  }, []);

  const onGetPurchaseAttribution = useCallback(async () => {
    const trimmed = productId.trim();
    const attribution: PurchaseAttribution | null = await getPurchaseAttribution(
      trimmed ? { productId: trimmed } : undefined,
    );
    setOfferId(attribution?.offerId ?? "none");
    setPurchaseSummary(
      attribution
        ? JSON.stringify({
            platform: attribution.platform,
            clickId: attribution.clickId,
            offerId: attribution.offerId,
          })
        : "null",
    );
    const [token, obfuscated] = await Promise.all([
      client.getAppleAppAccountToken(),
      client.getGooglePlayObfuscatedAccountId(),
    ]);
    setAppleToken(token ?? "none");
    setGoogleObfuscatedId(obfuscated ?? "none");
  }, [client, getPurchaseAttribution, productId]);

  const onReportConversion = useCallback(async () => {
    const value = conversionId.trim();
    const result =
      Platform.OS === "ios"
        ? await reportConversion({ transactionId: value })
        : await reportConversion({ purchaseToken: value });
    setConversionResult(JSON.stringify(result));
  }, [conversionId, reportConversion]);

  const onCaptureInstallReferrer = useCallback(async () => {
    const captured = await client.captureInstallReferrer(referrer.trim());
    setReferrerResult(captured ?? "none");
  }, [client, referrer]);

  const onRefresh = useCallback(async () => {
    await refresh();
    await reloadUserId();
    setRefreshResult("refreshed");
  }, [refresh, reloadUserId]);

  const onRetryPendingIdentify = useCallback(async () => {
    await client.retryPendingIdentify();
    setRetryResult("retried");
  }, [client]);

  return (
    <ScrollView testID="debug-scroll" contentContainerStyle={styles.container}>
      <Text style={styles.title}>BR Sample debug</Text>

      <Text style={styles.section}>Status</Text>
      <Row label="platform">
        <Text testID="platform" style={styles.value}>
          {Platform.OS}
        </Text>
      </Row>
      <Row label="instanceUrl">
        <Text testID="instance-url" style={styles.value}>
          {instanceUrl}
        </Text>
      </Row>
      <Row label="ready">
        <Text testID="ready" style={styles.value}>
          {String(ready)}
        </Text>
      </Row>
      <Row label="clickId">
        <Text testID="click-id" style={styles.value} selectable>
          {clickId ?? "none"}
        </Text>
      </Row>
      <Row label="partner">
        <Text testID="referral-partner" style={styles.value}>
          {referral?.partner.name ?? "none"}
        </Text>
      </Row>
      <Row label="discount">
        <Text testID="referral-discount" style={styles.value}>
          {discountText(referral?.discount ?? null)}
        </Text>
      </Row>
      <Row label="stored user id">
        <Text testID="stored-user-id" style={styles.value} selectable>
          {userId ?? "none"}
        </Text>
      </Row>

      <Text style={styles.section}>User</Text>
      <Button testID="new-user-button" label="New user" onPress={() => void onNewUser()} />
      <View style={styles.buttonRow}>
        <Button
          testID="identify-button"
          label="Identify"
          onPress={() => void onIdentify(false)}
        />
        <Button
          testID="identify-signup-button"
          label="Identify + signup"
          onPress={() => void onIdentify(true)}
        />
      </View>
      <Button testID="sign-out-button" label="Sign out" onPress={() => void onSignOut()} />
      <Row label="identify result">
        <Text testID="identify-result" style={styles.value} selectable>
          {identifyResult}
        </Text>
      </Row>

      <Text style={styles.section}>Code</Text>
      <TextInput
        testID="code-input"
        style={styles.input}
        value={code}
        onChangeText={setCode}
        placeholder="Partner code (e.g. alice)"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={styles.buttonRow}>
        <Button testID="apply-code-button" label="Apply" onPress={() => void onApplyCode()} />
        <Button testID="paste-code-button" label="Paste code" onPress={() => void onPasteCode()} />
      </View>
      <Row label="apply result">
        <Text testID="apply-result" style={styles.value} selectable>
          {applyResult}
        </Text>
      </Row>

      <Text style={styles.section}>Purchase params</Text>
      <TextInput
        testID="product-input"
        style={styles.input}
        value={productId}
        onChangeText={setProductId}
        placeholder="productId"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button
        testID="get-purchase-button"
        label="Get purchase attribution"
        onPress={() => void onGetPurchaseAttribution()}
      />
      <Row label="offerId">
        <Text testID="purchase-offer-id" style={styles.value} selectable>
          {offerId}
        </Text>
      </Row>
      <Row label="apple token">
        <Text testID="apple-token" style={styles.value} selectable>
          {appleToken}
        </Text>
      </Row>
      <Row label="google obfuscated id">
        <Text testID="google-obfuscated-id" style={styles.value} selectable>
          {googleObfuscatedId}
        </Text>
      </Row>
      <Row label="purchase summary">
        <Text testID="purchase-summary" style={styles.value} selectable>
          {purchaseSummary}
        </Text>
      </Row>

      <Text style={styles.section}>Report</Text>
      <TextInput
        testID="conversion-input"
        style={styles.input}
        value={conversionId}
        onChangeText={setConversionId}
        placeholder={
          Platform.OS === "ios" ? "transactionId" : "purchaseToken"
        }
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button
        testID="report-button"
        label="Report conversion"
        onPress={() => void onReportConversion()}
      />
      <Row label="conversion result">
        <Text testID="conversion-result" style={styles.value} selectable>
          {conversionResult}
        </Text>
      </Row>

      <Text style={styles.section}>Install referrer (debug)</Text>
      <TextInput
        testID="install-referrer-input"
        style={styles.input}
        value={referrer}
        onChangeText={setReferrer}
        placeholder="betterrewards_referral=clk_...&via=alice"
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      <Button
        testID="capture-referrer-button"
        label="Capture install referrer"
        onPress={() => void onCaptureInstallReferrer()}
      />
      <Row label="referrer result">
        <Text testID="install-referrer-result" style={styles.value} selectable>
          {referrerResult}
        </Text>
      </Row>

      <Text style={styles.section}>Misc</Text>
      <View style={styles.buttonRow}>
        <Button testID="refresh-button" label="Refresh" onPress={() => void onRefresh()} />
        <Button
          testID="retry-identify-button"
          label="Retry pending identify"
          onPress={() => void onRetryPendingIdentify()}
        />
      </View>
      <Row label="refresh">
        <Text testID="refresh-result" style={styles.value}>
          {refreshResult}
        </Text>
      </Row>
      <Row label="retry">
        <Text testID="retry-result" style={styles.value}>
          {retryResult}
        </Text>
      </Row>
    </ScrollView>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}: </Text>
      {children}
    </View>
  );
}

function Button({
  testID,
  label,
  onPress,
}: {
  testID: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable testID={testID} accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },
  buttonRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
});
