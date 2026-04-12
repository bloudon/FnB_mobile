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
  Animated,
  Platform,
  Pressable,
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

function SkeletonRow() {
  const anim = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return (
    <Animated.View style={[skeletonStyles.row, { opacity: anim }]}>
      <View style={skeletonStyles.nameBlock} />
      <View style={skeletonStyles.controls} />
    </Animated.View>
  );
}

const skeletonStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  nameBlock: {
    flex: 1,
    height: 14,
    borderRadius: 6,
    backgroundColor: "#E5E7EB",
  },
  controls: {
    width: 120,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#E5E7EB",
  },
});

interface ItemRowProps {
  item: InventoryItem;
  count: number;
  onIncrement: () => void;
  onDecrement: () => void;
  onChangeCount: (value: number) => void;
  colors: ReturnType<typeof useColors>;
}

function ItemRow({ item, count, onIncrement, onDecrement, onChangeCount, colors }: ItemRowProps) {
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
    >
      <View style={styles.itemInfo}>
        <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={2}>
          {item.name}
        </Text>
        {item.unit ? (
          <View style={[styles.unitBadge, { backgroundColor: colors.secondary }]}>
            <Text style={[styles.unitText, { color: colors.mutedForeground }]}>{item.unit}</Text>
          </View>
        ) : null}
      </View>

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
        >
          <Feather name="minus" size={16} color={colors.foreground} />
        </Pressable>

        <TextInput
          ref={inputRef}
          style={[
            styles.countInput,
            {
              color: isCounted ? "#1B4332" : colors.foreground,
              borderColor: isCounted ? "#16A34A" : colors.border,
              backgroundColor: isCounted ? "#DCFCE7" : colors.card,
              fontWeight: isCounted ? "700" : "500",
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
          <Feather name="plus" size={16} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

export default function CountScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const topPad = Platform.OS === "web" ? 0 : insets.top;

  const { sections, allItems, isLoading, error, refetch } = useSessionInventory(id ?? "");
  const { saveCount, flushAll } = useUpdateItemCount(id ?? "");

  const [localCounts, setLocalCounts] = useState<Record<string, number>>({});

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

  const { countedItems, totalItems } = useMemo(() => {
    const total = allItems.length;
    const counted = allItems.filter(
      (i) => (localCounts[i.id] ?? i.currentCount) > 0
    ).length;
    return { countedItems: counted, totalItems: total };
  }, [allItems, localCounts]);

  const progress = totalItems > 0 ? countedItems / totalItems : 0;
  const progressPct = Math.round(progress * 100);

  const handleBack = useCallback(() => {
    flushAll();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [flushAll]);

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
        colors={colors}
      />
    ),
    [localCounts, handleIncrement, handleDecrement, handleChangeCount, colors]
  );

  const keyExtractor = useCallback((item: InventoryItem) => item.id, []);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <View style={styles.headerRow}>
          <Pressable style={styles.backBtn} onPress={handleBack} hitSlop={8}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Count Items
          </Text>
          <View style={{ width: 40 }} />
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
                  { width: `${progressPct}%` as unknown as number },
                ]}
              />
            </View>
          </View>
        )}
      </View>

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
            No inventory items have been set up for this session yet. Ask your manager to configure the inventory list.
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
          stickySectionHeadersEnabled
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          testID="inventory-section-list"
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
  headerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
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
});
