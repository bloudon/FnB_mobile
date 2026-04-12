import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useSessionInventory, InventoryItem, InventorySection } from "@/hooks/useSessionInventory";
import { useUpdateItemCount } from "@/hooks/useUpdateItemCount";
import { useScan } from "@/context/ScanContext";

interface ItemRowProps {
  item: InventoryItem;
  count: number;
  onIncrement: () => void;
  onDecrement: () => void;
  onChangeCount: (value: number) => void;
  onTap: () => void;
  colors: ReturnType<typeof useColors>;
}

function ItemRow({ item, count, onIncrement, onDecrement, onChangeCount, onTap, colors }: ItemRowProps) {
  const [inputVal, setInputVal] = useState(String(count));
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    setInputVal(String(count));
  }, [count]);

  const handleInputBlur = () => {
    const parsed = parseInt(inputVal, 10);
    if (!isNaN(parsed) && parsed >= 0) {
      onChangeCount(parsed);
    } else {
      setInputVal(String(count));
    }
  };

  const handleInputSubmit = () => {
    const parsed = parseInt(inputVal, 10);
    if (!isNaN(parsed) && parsed >= 0) {
      onChangeCount(parsed);
    } else {
      setInputVal(String(count));
    }
    inputRef.current?.blur();
  };

  const isCounted = count > 0;

  return (
    <View
      style={[
        styles.itemRow,
        { borderBottomColor: colors.border },
        isCounted && { backgroundColor: "#F0FDF4" },
      ]}
      testID={`item-row-${item.id}`}
    >
      <Pressable
        style={({ pressed }) => [styles.itemInfo, pressed && { opacity: 0.7 }]}
        onPress={onTap}
        hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
      >
        <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={2}>
          {item.name}
        </Text>
        {item.unit ? (
          <View style={[styles.unitBadge, { backgroundColor: colors.secondary }]}>
            <Text style={[styles.unitText, { color: colors.mutedForeground }]}>{item.unit}</Text>
          </View>
        ) : null}
      </Pressable>

      <View style={styles.countControls}>
        <Pressable
          style={({ pressed }) => [
            styles.controlBtn,
            { backgroundColor: colors.secondary, borderColor: colors.border },
            count === 0 && { opacity: 0.35 },
            pressed && { opacity: 0.55 },
          ]}
          onPress={onDecrement}
          hitSlop={8}
          disabled={count === 0}
          testID={`decrement-btn-${item.id}`}
        >
          <Text style={{ fontSize: 20, fontWeight: "600", color: colors.foreground, lineHeight: 22 }}>−</Text>
        </Pressable>

        <TextInput
          ref={inputRef}
          style={[
            styles.countInput,
            {
              color: "#0A0A0A",
              borderColor: isCounted ? "#16A34A" : colors.border,
              backgroundColor: isCounted ? "#DCFCE7" : "#fff",
            },
          ]}
          value={inputVal}
          onChangeText={setInputVal}
          onBlur={handleInputBlur}
          onSubmitEditing={handleInputSubmit}
          keyboardType="numeric"
          returnKeyType="done"
          selectTextOnFocus
          textAlign="center"
          maxLength={6}
          testID={`count-input-${item.id}`}
        />

        <Pressable
          style={({ pressed }) => [
            styles.controlBtn,
            { backgroundColor: "#1B4332", borderColor: "#1B4332" },
            pressed && { opacity: 0.75 },
          ]}
          onPress={onIncrement}
          hitSlop={8}
          testID={`increment-btn-${item.id}`}
        >
          <Text style={{ fontSize: 20, fontWeight: "600", color: "#fff", lineHeight: 22 }}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function CountScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { setSelectedItemId, setSelectedItemName, setScanCategoryId, setScanLocationId } = useScan();
  const {
    id,
    sessionName,
    groupType,
    groupName,
    categoryId,
    locationId,
  } = useLocalSearchParams<{
    id: string;
    sessionName?: string;
    groupType?: string;
    groupName?: string;
    categoryId?: string;
    locationId?: string;
  }>();
  const topPad = Platform.OS === "web" ? 0 : insets.top;

  const filter = useMemo(() => {
    if (categoryId) return { categoryId };
    if (locationId) return { locationId };
    return undefined;
  }, [categoryId, locationId]);

  const { sections, allItems, isLoading, error, refetch } = useSessionInventory(id ?? "", filter);
  const { saveCount, flushAll, hasSaveError, clearSaveError } = useUpdateItemCount(id ?? "");

  const [localCounts, setLocalCounts] = useState<Record<string, number>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
  }, [refetch]);

  const handleSync = useCallback(async () => {
    setIsSyncing(true);
    clearSaveError();
    await flushAll();
    setIsSyncing(false);
  }, [flushAll, clearSaveError]);

  useFocusEffect(
    useCallback(() => {
      if (id) refetch();
    }, [id, refetch])
  );

  useEffect(() => {
    if (allItems.length > 0) {
      setLocalCounts((prev) => {
        const next: Record<string, number> = {};
        for (const item of allItems) {
          next[item.id] = prev[item.id] ?? item.currentCount;
        }
        return next;
      });
    }
  }, [allItems]);

  const handleIncrement = useCallback(
    (itemId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setLocalCounts((prev) => {
        const next = { ...prev, [itemId]: (prev[itemId] ?? 0) + 1 };
        saveCount(itemId, next[itemId]);
        return next;
      });
    },
    [saveCount]
  );

  const handleDecrement = useCallback(
    (itemId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setLocalCounts((prev) => {
        const cur = prev[itemId] ?? 0;
        if (cur === 0) return prev;
        const next = { ...prev, [itemId]: cur - 1 };
        saveCount(itemId, next[itemId]);
        return next;
      });
    },
    [saveCount]
  );

  const handleChangeCount = useCallback(
    (itemId: string, value: number) => {
      const clamped = Math.max(0, value);
      setLocalCounts((prev) => {
        const next = { ...prev, [itemId]: clamped };
        saveCount(itemId, clamped);
        return next;
      });
    },
    [saveCount]
  );

  const handleItemTap = useCallback(
    (item: InventoryItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push({
        pathname: "/session/item",
        params: {
          sessionId: id ?? "",
          itemId: item.id,
          itemName: item.name,
          unit: item.unit ?? "",
          categoryName: item.categoryName ?? "",
          locationName: item.locationName ?? "",
          expectedCount: item.expectedCount != null ? String(item.expectedCount) : "",
          currentCount: String(localCounts[item.id] ?? item.currentCount),
          sessionName: sessionName ?? "",
          groupType: groupType ?? "",
          groupName: groupName ?? "",
        },
      });
    },
    [id, sessionName, groupType, groupName, localCounts]
  );

  const handleScanSegment = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedItemId(null);
    setSelectedItemName(null);
    if (categoryId) {
      setScanCategoryId(categoryId);
      setScanLocationId(null);
    } else if (locationId) {
      setScanCategoryId(null);
      setScanLocationId(locationId);
    } else {
      setScanCategoryId(null);
      setScanLocationId(null);
    }
    router.push("/camera");
  }, [setSelectedItemId, setSelectedItemName, setScanCategoryId, setScanLocationId, categoryId, locationId]);

  const { countedItems, totalItems } = useMemo(() => {
    const total = allItems.length;
    const counted = allItems.filter(
      (i) => (localCounts[i.id] ?? i.currentCount) > 0
    ).length;
    return { countedItems: counted, totalItems: total };
  }, [allItems, localCounts]);

  const progress = totalItems > 0 ? countedItems / totalItems : 0;
  const progressPct = Math.round(progress * 100);

  const handleBack = useCallback(async () => {
    await flushAll();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [flushAll]);

  const hasSegment = !!(groupName);

  const renderSectionHeader = useCallback(
    ({ section }: { section: InventorySection }) => {
      const sectionCounted = section.data.filter(
        (i) => (localCounts[i.id] ?? i.currentCount) > 0
      ).length;
      const sectionTotal = section.data.length;
      return (
        <View
          style={[
            styles.sectionHeader,
            { backgroundColor: colors.background, borderBottomColor: colors.border },
          ]}
        >
          <Feather name="tag" size={13} color="#1B4332" />
          <Text style={[styles.sectionHeaderText, { color: colors.foreground }]}>
            {section.categoryName}
          </Text>
          <View
            style={[
              styles.sectionBadge,
              {
                backgroundColor:
                  sectionCounted === sectionTotal && sectionTotal > 0
                    ? "#DCFCE7"
                    : colors.secondary,
              },
            ]}
          >
            <Text
              style={[
                styles.sectionBadgeText,
                {
                  color:
                    sectionCounted === sectionTotal && sectionTotal > 0
                      ? "#15803D"
                      : colors.mutedForeground,
                },
              ]}
            >
              {sectionCounted}/{sectionTotal}
            </Text>
          </View>
        </View>
      );
    },
    [colors, localCounts]
  );

  const renderItem = useCallback(
    ({ item }: { item: InventoryItem }) => (
      <ItemRow
        item={item}
        count={localCounts[item.id] ?? item.currentCount}
        onIncrement={() => handleIncrement(item.id)}
        onDecrement={() => handleDecrement(item.id)}
        onChangeCount={(v) => handleChangeCount(item.id, v)}
        onTap={() => handleItemTap(item)}
        colors={colors}
      />
    ),
    [localCounts, handleIncrement, handleDecrement, handleChangeCount, handleItemTap, colors]
  );

  const keyExtractor = useCallback((item: InventoryItem) => item.id, []);

  const SegmentDetailCard = useMemo(() => {
    if (!hasSegment || isLoading || error) return null;
    const groupIcon = groupType === "location" ? "map-pin" : "tag";
    const isComplete = totalItems > 0 && countedItems === totalItems;

    return (
      <View style={[styles.segmentCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.segmentCardTop}>
          <View style={[styles.segmentIcon, { backgroundColor: groupType === "location" ? "#DBEAFE" : "#EDE9FE" }]}>
            <Feather name={groupIcon} size={18} color={groupType === "location" ? "#1D4ED8" : "#7C3AED"} />
          </View>
          <View style={styles.segmentInfo}>
            <Text style={[styles.segmentName, { color: colors.foreground }]} numberOfLines={1}>
              {groupName}
            </Text>
            <Text style={[styles.segmentProgress, { color: isComplete ? "#059669" : colors.mutedForeground }]}>
              {countedItems} of {totalItems} items counted
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.segmentScanBtn,
              { opacity: pressed ? 0.75 : 1 },
            ]}
            onPress={handleScanSegment}
            testID="scan-segment-btn"
          >
            <Feather name="camera" size={16} color="#D97706" />
            <Text style={styles.segmentScanText}>Scan</Text>
          </Pressable>
        </View>
        {totalItems > 0 && (
          <View style={styles.segmentProgressTrack}>
            <View
              style={[
                styles.segmentProgressFill,
                {
                  width: `${progressPct}%` as `${number}%`,
                  backgroundColor: isComplete ? "#22C55E" : "#D97706",
                },
              ]}
            />
          </View>
        )}
      </View>
    );
  }, [hasSegment, isLoading, error, groupType, groupName, countedItems, totalItems, progressPct, colors, handleScanSegment]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <View style={styles.headerRow}>
          <Pressable style={styles.backBtn} onPress={handleBack} hitSlop={8}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {hasSegment ? groupName : (sessionName ? sessionName : "Count Items")}
            </Text>
            {hasSegment && sessionName ? (
              <Text style={styles.headerSub} numberOfLines={1}>{sessionName}</Text>
            ) : null}
          </View>
          <Pressable
            style={({ pressed }) => [styles.syncBtn, pressed && { opacity: 0.65 }]}
            onPress={handleSync}
            disabled={isSyncing}
            hitSlop={8}
            testID="sync-btn"
          >
            {isSyncing ? (
              <ActivityIndicator size={14} color="#fff" />
            ) : (
              <Text style={styles.syncBtnText}>Save</Text>
            )}
          </Pressable>
        </View>

        {!isLoading && !error && totalItems > 0 && (
          <View style={styles.progressContainer}>
            <View style={styles.progressLabelRow}>
              <Text style={styles.progressLabel}>
                {countedItems} of {totalItems} items counted
              </Text>
              <Text style={styles.progressPct}>{progressPct}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${progressPct}%` as `${number}%` },
                ]}
              />
            </View>
          </View>
        )}
      </View>

      {hasSaveError && (
        <View style={styles.saveErrorBanner} testID="save-error-banner">
          <Text style={[styles.saveErrorText, { flex: 1 }]}>
            Some counts may not have saved
          </Text>
          <Pressable
            style={styles.retryInlineBtnText}
            onPress={async () => { clearSaveError(); await flushAll(); }}
          >
            <Text style={styles.retryInlineText}>Retry</Text>
          </Pressable>
          <Pressable onPress={clearSaveError} hitSlop={8}>
            <Text style={{ color: "#fff", fontSize: 16, paddingLeft: 8 }}>✕</Text>
          </Pressable>
        </View>
      )}

      {isLoading ? (
        <View style={styles.centeredContainer}>
          <ActivityIndicator color="#1B4332" size="large" />
          <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>
            Loading inventory…
          </Text>
        </View>
      ) : error ? (
        <View style={styles.centeredContainer}>
          <Feather name="alert-circle" size={28} color="#EF4444" />
          <Text style={[styles.errorText, { color: "#EF4444" }]}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={refetch}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </Pressable>
        </View>
      ) : sections.length === 0 ? (
        <View style={styles.centeredContainer}>
          <Feather name="inbox" size={40} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            No inventory items
          </Text>
          <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
            {hasSegment
              ? `No items found in "${groupName}". Try a different segment.`
              : "No inventory items have been set up for this session yet."}
          </Text>
          <Pressable style={styles.goBackBtn} onPress={handleBack} testID="go-back-btn">
            <Text style={styles.goBackBtnText}>Go Back</Text>
          </Pressable>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          ListHeaderComponent={SegmentDetailCard}
          stickySectionHeadersEnabled
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          testID="inventory-section-list"
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor="#1B4332"
              colors={["#1B4332"]}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  header: {
    backgroundColor: "#0A0A0A",
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 14,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
    textAlign: "center",
  },
  headerSub: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.55)",
    textAlign: "center",
  },

  progressContainer: { gap: 6 },
  progressLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressLabel: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.7)",
  },
  progressPct: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    fontWeight: "600",
    color: "#fff",
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.15)",
    overflow: "hidden",
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#22C55E",
  },

  segmentCard: {
    margin: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  segmentCardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  segmentIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentInfo: {
    flex: 1,
    gap: 2,
  },
  segmentName: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  segmentProgress: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  segmentScanBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#D97706",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  segmentScanText: {
    fontSize: 13,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#D97706",
  },
  segmentProgressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#E5E7EB",
    overflow: "hidden",
  },
  segmentProgressFill: {
    height: 6,
    borderRadius: 3,
  },

  centeredContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  errorText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 28,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#1B4332",
  },
  retryBtnText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    fontWeight: "600",
    color: "#1B4332",
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  emptyBody: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 21,
  },
  goBackBtn: {
    marginTop: 4,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 12,
    backgroundColor: "#1B4332",
  },
  goBackBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionHeaderText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  sectionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  sectionBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },

  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  itemInfo: {
    flex: 1,
    gap: 4,
  },
  itemName: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 19,
  },
  unitBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  unitText: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },

  countControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  controlBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  countInput: {
    width: 52,
    height: 36,
    borderRadius: 8,
    borderWidth: 1.5,
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
    paddingHorizontal: 4,
  },

  saveErrorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#B45309",
  },
  saveErrorText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#fff",
  },
  retryInlineBtnText: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  retryInlineText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    fontWeight: "600",
    color: "#fff",
  },

  syncBtn: {
    width: 52,
    height: 32,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  syncBtnText: {
    fontSize: 13,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },
});
