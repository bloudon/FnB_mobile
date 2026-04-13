import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScan } from "@/context/ScanContext";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";

type Confidence = "high" | "medium" | "low";

type InventoryItem = {
  name: string;
  value: string;
  confidence: Confidence | null;
};

type ScanItem = {
  name: string;
  qty: number;
};

type SegmentLine = {
  id: string;
  name: string;
};

type SegmentApplyResult = {
  applied: Array<{ name: string; qty: number }>;
  unmatched: string[];
  error: string | null;
};

const CONFIDENCE_COLORS: Record<Confidence, { bg: string; text: string }> = {
  high: { bg: "#DCFCE7", text: "#166534" },
  medium: { bg: "#FEF3C7", text: "#92400E" },
  low: { bg: "#FEE2E2", text: "#991B1B" },
};

function formatData(data: unknown): string {
  try {
    if (typeof data === "string") return data;
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

function renderInventoryItems(data: unknown): { hasItems: boolean; items: InventoryItem[] } {
  if (!data || typeof data !== "object") return { hasItems: false, items: [] };

  const obj = data as Record<string, unknown>;
  const candidates = [
    obj["items"],
    obj["inventory"],
    obj["results"],
    obj["data"],
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.length > 0) {
      const items = candidate.slice(0, 20).map((item: unknown): InventoryItem => {
        if (typeof item === "object" && item !== null) {
          const o = item as Record<string, unknown>;
          const name =
            String(o["name"] ?? o["item"] ?? o["product"] ?? o["label"] ?? "Item");
          const count =
            o["count"] ?? o["quantity"] ?? o["qty"] ?? o["amount"] ?? "";
          const unit = o["unit"] ?? o["uom"] ?? "";
          const value = [count, unit].filter(Boolean).join(" ") || "—";
          const raw = o["confidence"];
          const confidence: Confidence | null =
            raw === "high" || raw === "medium" || raw === "low" ? raw : null;
          return { name, value, confidence };
        }
        return { name: String(item), value: "", confidence: null };
      });
      return { hasItems: true, items };
    }
  }

  return { hasItems: false, items: [] };
}

function getFrameCount(data: unknown): number | null {
  if (!data || typeof data !== "object") return null;
  const fc = (data as Record<string, unknown>)["frameCount"];
  return typeof fc === "number" ? fc : null;
}

function getNotes(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const n = (data as Record<string, unknown>)["notes"];
  if (!Array.isArray(n)) return [];
  return n.filter((x): x is string => typeof x === "string");
}

function parseNumericCount(value: string): number | null {
  if (!value || value === "—") return null;
  const match = value.match(/^(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : null;
}

function extractScanItems(data: unknown): ScanItem[] {
  if (!data || typeof data !== "object") return [];
  const obj = data as Record<string, unknown>;
  const candidates = [obj["items"], obj["inventory"], obj["results"], obj["data"]];
  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.length > 0) {
      return candidate.slice(0, 50).flatMap((item: unknown): ScanItem[] => {
        if (typeof item === "object" && item !== null) {
          const o = item as Record<string, unknown>;
          const name = String(o["name"] ?? o["item"] ?? o["product"] ?? "").trim();
          const rawQty =
            o["estimatedQty"] ?? o["quantity"] ?? o["count"] ?? o["qty"] ?? o["amount"];
          const qty =
            typeof rawQty === "number"
              ? rawQty
              : typeof rawQty === "string"
              ? parseFloat(rawQty)
              : NaN;
          if (name && !isNaN(qty) && qty >= 0) {
            return [{ name, qty: Math.round(qty) }];
          }
        }
        return [];
      });
    }
  }
  return [];
}

function extractLines(json: unknown): SegmentLine[] {
  let raws: Record<string, unknown>[] = [];
  if (Array.isArray(json)) {
    raws = json as Record<string, unknown>[];
  } else if (json && typeof json === "object") {
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.items)) {
      raws = obj.items as Record<string, unknown>[];
    } else if (Array.isArray(obj.data)) {
      raws = obj.data as Record<string, unknown>[];
    } else if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
      const inner = obj.data as Record<string, unknown>;
      if (Array.isArray(inner.items)) raws = inner.items as Record<string, unknown>[];
    }
  }
  return raws
    .map((raw) => ({
      id: String(raw.id ?? raw.inventoryItemId ?? raw.inventory_item_id ?? ""),
      name: String(raw.name ?? "").trim(),
    }))
    .filter((l) => l.id && l.name);
}

function bestLineMatch(aiName: string, lines: SegmentLine[]): SegmentLine | null {
  const ai = aiName.toLowerCase();
  const exact = lines.find((l) => l.name.toLowerCase() === ai);
  if (exact) return exact;
  const aiContains = lines.find((l) => ai.includes(l.name.toLowerCase()));
  if (aiContains) return aiContains;
  const lineContains = lines.find((l) => l.name.toLowerCase().includes(ai));
  if (lineContains) return lineContains;
  return null;
}

export default function ResultsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { getToken } = useAuth();
  const {
    lastResult,
    setLastResult,
    selectedItemId,
    setSelectedItemId,
    selectedItemName,
    setSelectedItemName,
    selectedSessionId,
    backendUrl,
    scanCategoryId,
    scanLocationId,
  } = useScan();

  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applyCountStr, setApplyCountStr] = useState("0");
  const autoApplyAttempted = useRef(false);
  const appliedItemNameRef = useRef<string | null>(null);

  const [segmentApplying, setSegmentApplying] = useState(false);
  const [segmentResult, setSegmentResult] = useState<SegmentApplyResult | null>(null);
  const segmentApplyAttempted = useRef(false);

  useEffect(() => {
    if (lastResult?.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [lastResult]);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const isSegmentScan =
    !selectedItemId &&
    !!selectedSessionId &&
    !!(scanCategoryId || scanLocationId);

  const doSegmentApply = useCallback(async () => {
    const scanData = lastResult?.data;
    if (!selectedSessionId || (!scanCategoryId && !scanLocationId) || !scanData) return;
    setSegmentApplying(true);
    const result: SegmentApplyResult = { applied: [], unmatched: [], error: null };
    try {
      const scanItems = extractScanItems(scanData);
      if (!scanItems.length) {
        result.error = "No countable items found in scan response.";
        setSegmentResult(result);
        return;
      }
      const token = await getToken();
      const params = new URLSearchParams();
      if (scanCategoryId) params.set("categoryId", scanCategoryId);
      else if (scanLocationId) params.set("locationId", scanLocationId);
      const invUrl = `${backendUrl}/api/mobile/sessions/${selectedSessionId}/inventory?${params}`;
      const invRes = await fetch(invUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!invRes.ok) {
        result.error = `Could not load inventory lines. (${invRes.status})`;
        setSegmentResult(result);
        return;
      }
      const invJson = (await invRes.json()) as unknown;
      const lines = extractLines(invJson);
      await Promise.all(
        scanItems.map(async (scanItem) => {
          const line = bestLineMatch(scanItem.name, lines);
          if (!line) {
            result.unmatched.push(scanItem.name);
            return;
          }
          const patchRes = await fetch(
            `${backendUrl}/api/mobile/sessions/${selectedSessionId}/lines/${line.id}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ count: scanItem.qty }),
            }
          );
          if (patchRes.ok) {
            result.applied.push({ name: line.name, qty: scanItem.qty });
          } else {
            result.unmatched.push(scanItem.name);
          }
        })
      );
      if (result.applied.length > 0) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch {
      result.error = "Network error while applying counts.";
    } finally {
      setSegmentApplying(false);
      setSegmentResult(result);
      const delay = result.applied.length > 0 ? 1500 : 2500;
      setTimeout(() => {
        router.back();
        setTimeout(() => router.back(), 320);
      }, delay);
    }
  }, [backendUrl, getToken, selectedSessionId, scanCategoryId, scanLocationId, lastResult]);

  useEffect(() => {
    if (
      isSegmentScan &&
      lastResult?.success &&
      !segmentApplyAttempted.current &&
      !segmentApplying &&
      !segmentResult
    ) {
      segmentApplyAttempted.current = true;
      doSegmentApply();
    }
  }, [isSegmentScan, lastResult, segmentApplying, segmentResult, doSegmentApply]);

  const handleScanAgain = () => {
    setLastResult(null);
    router.replace("/camera");
  };

  const handleHome = () => {
    setLastResult(null);
    setSelectedItemId(null);
    setSelectedItemName(null);
    router.replace("/");
  };

  if (!lastResult) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Feather name="inbox" size={48} color={colors.mutedForeground} />
        <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
          No scan results yet
        </Text>
        <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
          Scan an inventory item to see the results here.
        </Text>
        <Pressable
          style={({ pressed }) => [
            styles.primaryBtn,
            { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
          ]}
          onPress={handleScanAgain}
        >
          <Feather name="camera" size={18} color={colors.primaryForeground} />
          <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
            Start Scanning
          </Text>
        </Pressable>
      </View>
    );
  }

  const { success, statusCode, data, error } = lastResult;
  const { hasItems, items } = renderInventoryItems(data);
  const frameCount = data !== undefined ? getFrameCount(data) : null;
  const notes = data !== undefined ? getNotes(data) : [];

  const suggestedCount = useMemo(() => {
    if (!selectedItemId || !selectedItemName || !items.length) return null;
    const normalizedName = selectedItemName.toLowerCase().trim();
    const nameMatch = items.find(
      (i) =>
        i.name.toLowerCase().includes(normalizedName) ||
        normalizedName.includes(i.name.toLowerCase())
    );
    const picked = nameMatch ?? (items.length === 1 ? items[0] : null);
    return picked ? parseNumericCount(picked.value) : null;
  }, [selectedItemId, selectedItemName, items]);

  useEffect(() => {
    if (suggestedCount !== null) {
      setApplyCountStr(String(suggestedCount));
    }
  }, [suggestedCount]);

  const doApply = useCallback(
    async (itemId: string, sessionId: string, count: number) => {
      setApplying(true);
      setApplyError(null);
      try {
        const token = await getToken();
        const res = await fetch(
          `${backendUrl}/api/mobile/sessions/${sessionId}/lines/${itemId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ count }),
          }
        );
        if (res.ok) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          appliedItemNameRef.current = selectedItemName;
          setApplied(true);
          setSelectedItemId(null);
          setSelectedItemName(null);
          setTimeout(() => {
            router.back();
            setTimeout(() => router.back(), 320);
          }, 800);
        } else {
          setApplyError(`Failed to save count. (${res.status})`);
        }
      } catch {
        setApplyError("Network error. Could not save count.");
      } finally {
        setApplying(false);
      }
    },
    [backendUrl, getToken, selectedItemName, setSelectedItemId, setSelectedItemName]
  );

  useEffect(() => {
    if (
      selectedItemId &&
      selectedSessionId &&
      success &&
      suggestedCount !== null &&
      !autoApplyAttempted.current &&
      !applying &&
      !applied
    ) {
      autoApplyAttempted.current = true;
      doApply(selectedItemId, selectedSessionId, suggestedCount);
    }
  }, [selectedItemId, selectedSessionId, success, suggestedCount, applying, applied, doApply]);

  const handleApplyToItem = async () => {
    if (!selectedItemId || !selectedSessionId) return;
    const count = parseInt(applyCountStr, 10);
    if (isNaN(count) || count < 0) return;
    await doApply(selectedItemId, selectedSessionId, count);
  };

  const showItemApply = !applied && !!selectedItemId && !!selectedSessionId && success;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPad + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {segmentApplying && (
          <View style={[styles.applyCard, { borderColor: "#D97706" }]}>
            <View style={styles.applyCardHeader}>
              <View style={styles.applyIconWrap}>
                <ActivityIndicator size="small" color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.applyCardTitle}>Applying counts to segment…</Text>
                <Text style={styles.applyCardSub}>Matching items and saving counts</Text>
              </View>
            </View>
          </View>
        )}

        {segmentResult && (segmentResult.applied.length > 0 || segmentResult.unmatched.length > 0) && !segmentResult.error && (
          <View style={[styles.appliedBanner, { flexDirection: "column", alignItems: "flex-start", gap: 6 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Feather name="check-circle" size={18} color="#059669" />
              <Text style={styles.appliedText}>
                {segmentResult.applied.length} applied
                {segmentResult.unmatched.length > 0
                  ? ` · ${segmentResult.unmatched.length} not matched`
                  : ""}
                . Returning…
              </Text>
            </View>
            {segmentResult.applied.map((a, i) => (
              <Text
                key={i}
                style={[styles.appliedText, { fontSize: 13, paddingLeft: 28 }]}
              >
                • {a.name}: {a.qty}
              </Text>
            ))}
          </View>
        )}

        {segmentResult && segmentResult.unmatched.length > 0 && (
          <View style={[styles.applyCard, { borderColor: "#F59E0B" }]}>
            <View style={styles.applyCardHeader}>
              <View style={[styles.applyIconWrap, { backgroundColor: "#FEF3C7" }]}>
                <Feather name="alert-triangle" size={18} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.applyCardTitle}>
                  {segmentResult.unmatched.length}{" "}
                  {segmentResult.unmatched.length === 1 ? "item" : "items"} not matched
                </Text>
                <Text style={styles.applyCardSub}>Count these manually</Text>
              </View>
            </View>
            {segmentResult.unmatched.map((name, i) => (
              <Text key={i} style={[styles.applyCardSub, { paddingLeft: 4 }]}>
                • {name}
              </Text>
            ))}
          </View>
        )}

        {segmentResult && segmentResult.error && (
          <View style={[styles.applyCard, { borderColor: "#EF4444" }]}>
            <View style={styles.applyCardHeader}>
              <View style={[styles.applyIconWrap, { backgroundColor: "#FEE2E2" }]}>
                <Feather name="alert-circle" size={18} color="#DC2626" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.applyCardTitle, { color: "#991B1B" }]}>
                  Could not apply counts
                </Text>
                <Text style={[styles.applyCardSub, { color: "#B91C1C" }]}>
                  {segmentResult.error}
                </Text>
              </View>
            </View>
          </View>
        )}

        {applying && autoApplyAttempted.current && (
          <View style={[styles.applyCard, { borderColor: "#D97706" }]}>
            <View style={styles.applyCardHeader}>
              <View style={styles.applyIconWrap}>
                <ActivityIndicator size="small" color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.applyCardTitle}>Applying count automatically…</Text>
                <Text style={styles.applyCardSub} numberOfLines={1}>
                  {selectedItemName ?? "Selected item"}
                </Text>
              </View>
            </View>
          </View>
        )}

        {showItemApply && !applying && suggestedCount === null && (
          <View style={[styles.applyCard, { borderColor: "#D97706" }]}>
            <View style={styles.applyCardHeader}>
              <View style={styles.applyIconWrap}>
                <Feather name="zap" size={20} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.applyCardTitle}>Apply count to item</Text>
                <Text style={styles.applyCardSub} numberOfLines={1}>
                  {selectedItemName ?? "Selected item"}
                </Text>
              </View>
            </View>

            <Text style={styles.applyHint}>
              No matching count found. Enter the count manually.
            </Text>

            <View style={styles.applyInputRow}>
              <Text style={styles.applyInputLabel}>Count to apply</Text>
              <TextInput
                style={[styles.applyInput, { borderColor: "#D97706" }]}
                value={applyCountStr}
                onChangeText={setApplyCountStr}
                keyboardType="numeric"
                returnKeyType="done"
                selectTextOnFocus
                maxLength={6}
                testID="apply-count-input"
              />
            </View>

            {applyError ? (
              <Text style={styles.applyErrorText}>{applyError}</Text>
            ) : null}

            <Pressable
              style={({ pressed }) => [
                styles.applyBtn,
                { opacity: pressed || applying ? 0.75 : 1 },
              ]}
              onPress={handleApplyToItem}
              disabled={applying}
              testID="apply-count-btn"
            >
              <Feather name="check" size={18} color="#fff" />
              <Text style={styles.applyBtnText}>Apply Count</Text>
            </Pressable>
          </View>
        )}

        {applied && (
          <View style={[styles.appliedBanner]}>
            <Feather name="check-circle" size={18} color="#059669" />
            <Text style={styles.appliedText}>
              Count saved for {appliedItemNameRef.current ?? "item"}. Returning…
            </Text>
          </View>
        )}

        <View
          style={[
            styles.statusCard,
            {
              backgroundColor: success ? "#F0FDF4" : "#FEF2F2",
              borderColor: success ? "#BBF7D0" : "#FECACA",
            },
          ]}
        >
          <View
            style={[
              styles.statusIcon,
              { backgroundColor: success ? "#DCFCE7" : "#FEE2E2" },
            ]}
          >
            <Feather
              name={success ? "check-circle" : "alert-circle"}
              size={28}
              color={success ? "#059669" : "#DC2626"}
            />
          </View>
          <View style={styles.statusText}>
            <Text
              style={[
                styles.statusTitle,
                { color: success ? "#065F46" : "#991B1B" },
              ]}
            >
              {success ? "Scan Complete" : "Scan Failed"}
            </Text>
            {frameCount !== null && (
              <View style={styles.framePill}>
                <Text style={styles.framePillText}>
                  {frameCount} {frameCount === 1 ? "frame" : "frames"} analysed
                </Text>
              </View>
            )}
            {statusCode ? (
              <Text
                style={[
                  styles.statusMeta,
                  { color: success ? "#059669" : "#DC2626" },
                ]}
              >
                HTTP {statusCode}
              </Text>
            ) : null}
          </View>
        </View>

        {error && (
          <View
            style={[
              styles.errorBox,
              {
                backgroundColor: colors.muted,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
              Error
            </Text>
            <Text style={[styles.errorText, { color: colors.destructive }]}>
              {error}
            </Text>
          </View>
        )}

        {hasItems && (
          <View style={[styles.section, { backgroundColor: colors.card }]}>
            <View style={styles.sectionHeader}>
              <Feather name="package" size={16} color={colors.primary} />
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                Inventory Items ({items.length})
              </Text>
            </View>
            {items.map((item, i) => (
              <View
                key={i}
                style={[
                  styles.itemRow,
                  i < items.length - 1 && {
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[styles.itemName, { color: colors.foreground }]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                <View style={styles.itemRight}>
                  {item.value ? (
                    <View
                      style={[styles.itemBadge, { backgroundColor: colors.secondary }]}
                    >
                      <Text style={[styles.itemValue, { color: colors.primary }]}>
                        {item.value}
                      </Text>
                    </View>
                  ) : null}
                  {item.confidence ? (
                    <View
                      style={[
                        styles.confidenceBadge,
                        { backgroundColor: CONFIDENCE_COLORS[item.confidence].bg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.confidenceText,
                          { color: CONFIDENCE_COLORS[item.confidence].text },
                        ]}
                      >
                        {item.confidence.toUpperCase()}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        )}

        {notes.length > 0 && (
          <View style={[styles.section, { backgroundColor: colors.card }]}>
            <View style={styles.sectionHeader}>
              <Feather name="info" size={16} color={colors.accent} />
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                Notes ({notes.length})
              </Text>
            </View>
            {notes.map((note, i) => (
              <View
                key={i}
                style={[
                  styles.noteRow,
                  i < notes.length - 1 && {
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.noteBullet, { color: colors.mutedForeground }]}>
                  {"\u2022"}
                </Text>
                <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
                  {note}
                </Text>
              </View>
            ))}
          </View>
        )}

        {data !== undefined && (
          <View style={[styles.section, { backgroundColor: colors.card }]}>
            <View style={styles.sectionHeader}>
              <Feather name="code" size={16} color={colors.mutedForeground} />
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                {hasItems ? "Raw Response" : "Server Response"}
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.rawContainer}
            >
              <Text style={[styles.rawText, { color: colors.foreground }]}>
                {formatData(data)}
              </Text>
            </ScrollView>
          </View>
        )}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            borderTopColor: colors.border,
            backgroundColor: colors.card,
            paddingBottom: bottomPad + 12,
          },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              borderColor: colors.border,
              backgroundColor: colors.background,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
          onPress={handleHome}
        >
          <Feather name="home" size={16} color={colors.foreground} />
          <Text style={[styles.secondaryBtnText, { color: colors.foreground }]}>
            Home
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: colors.primary,
              opacity: pressed ? 0.88 : 1,
              flex: 1,
            },
          ]}
          onPress={handleScanAgain}
          testID="scan-again-button"
        >
          <Feather name="camera" size={16} color={colors.primaryForeground} />
          <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
            Scan Again
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 36,
    gap: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    fontFamily: "Inter_700Bold",
  },
  emptyDesc: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
    fontFamily: "Inter_400Regular",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },

  applyCard: {
    borderRadius: 14,
    borderWidth: 2,
    backgroundColor: "#FFFBEB",
    padding: 16,
    gap: 12,
  },
  applyCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  applyIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  applyCardTitle: {
    fontSize: 15,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: "#78350F",
  },
  applyCardSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#B45309",
    marginTop: 1,
  },
  applyHint: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#92400E",
  },
  applyInputRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  applyInputLabel: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    fontWeight: "500",
    color: "#78350F",
  },
  applyInput: {
    width: 80,
    height: 42,
    borderRadius: 10,
    borderWidth: 2,
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    fontWeight: "700",
    textAlign: "center",
    backgroundColor: "#fff",
    color: "#78350F",
  },
  applyErrorText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#DC2626",
  },
  applyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: "#D97706",
    paddingVertical: 13,
  },
  applyBtnText: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },

  appliedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 14,
  },
  appliedText: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    fontWeight: "500",
    color: "#059669",
  },

  statusCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
  },
  statusIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  statusText: {
    flex: 1,
    gap: 3,
  },
  statusTitle: {
    fontSize: 17,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
  },
  statusMeta: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  framePill: {
    alignSelf: "flex-start",
    backgroundColor: "#DCFCE7",
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginTop: 3,
  },
  framePillText: {
    fontSize: 12,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#166534",
  },
  errorBox: {
    borderRadius: 12,
    padding: 16,
    gap: 6,
    borderWidth: 1,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    fontFamily: "Inter_600SemiBold",
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Inter_400Regular",
  },
  section: {
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  itemName: {
    fontSize: 14,
    flex: 1,
    fontFamily: "Inter_400Regular",
  },
  itemRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  itemBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  itemValue: {
    fontSize: 13,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  confidenceBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  confidenceText: {
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.3,
  },
  noteRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  noteBullet: {
    fontSize: 16,
    lineHeight: 19,
    fontFamily: "Inter_400Regular",
  },
  noteText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: "Inter_400Regular",
  },
  rawContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  rawText: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: "Inter_400Regular",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    padding: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
});
