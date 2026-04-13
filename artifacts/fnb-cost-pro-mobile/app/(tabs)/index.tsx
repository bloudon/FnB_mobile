import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";
import { useDashboard, type DashboardScan } from "@/hooks/useDashboard";
import { useColors } from "@/hooks/useColors";

const logo = require("../../assets/images/fnb-logo.png");

function greeting(name?: string): string {
  const hour = new Date().getHours();
  const part = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  return name ? `Good ${part}, ${name.split(" ")[0]}` : `Good ${part}`;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  return `${days}d ago`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function SkeletonLine({
  width,
  height = 14,
  style,
}: {
  width: number | `${number}%`;
  height?: number;
  style?: object;
}) {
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
    <Animated.View
      style={[
        { width, height, borderRadius: 6, backgroundColor: "#E5E7EB", opacity: anim },
        style,
      ]}
    />
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const {
    setScanCategoryId,
    setScanLocationId,
    setSelectedItemId,
    setSelectedItemName,
  } = useScan();

  const { data: dashboard, isLoading: dashLoading, refetch: refetchDash } = useDashboard();

  const [refreshing, setRefreshing] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const onRefresh = async () => {
    setRefreshing(true);
    await refetchDash();
    setRefreshing(false);
  };

  const handleScan = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setScanCategoryId(null);
    setScanLocationId(null);
    setSelectedItemId(null);
    setSelectedItemName(null);
    router.push("/camera");
  };

  const handleSettings = () => {
    router.push("/settings");
  };

  const handleOpenInventory = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/inventory-web");
  };

  const businessName = dashboard?.businessName;
  const locationName = dashboard?.locationName;
  const recentScans: DashboardScan[] = dashboard?.recentScans ?? [];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <View style={styles.headerRow}>
          <Image source={logo} style={styles.logo} resizeMode="contain" />
          <Pressable
            style={styles.settingsBtn}
            onPress={handleSettings}
            testID="settings-button"
          >
            <Feather name="settings" size={22} color="rgba(255,255,255,0.8)" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad + 24 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        <View style={[styles.greetingCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.greetingText, { color: colors.foreground }]}>
            {greeting(user?.name)}
          </Text>
          {dashLoading ? (
            <View style={{ gap: 8, marginTop: 4 }}>
              <SkeletonLine width="60%" height={16} />
              <SkeletonLine width="40%" height={13} />
            </View>
          ) : businessName ? (
            <>
              <Text style={[styles.businessName, { color: colors.primary }]}>
                {businessName}
              </Text>
              {locationName ? (
                <View style={styles.locationRow}>
                  <Feather name="map-pin" size={13} color={colors.mutedForeground} />
                  <Text style={[styles.locationText, { color: colors.mutedForeground }]}>
                    {locationName}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <Text style={[styles.businessName, { color: colors.mutedForeground }]}>
              {user?.email ?? ""}
            </Text>
          )}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.inventoryCard,
            { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
          ]}
          onPress={handleOpenInventory}
          testID="inventory-sessions-button"
        >
          <View style={[styles.inventoryIconWrap, { backgroundColor: "#DCFCE7" }]}>
            <Feather name="layers" size={22} color="#1B4332" />
          </View>
          <View style={styles.inventoryCardContent}>
            <Text style={[styles.inventoryCardTitle, { color: colors.foreground }]}>
              Inventory Sessions
            </Text>
            <Text style={[styles.inventoryCardSubtitle, { color: colors.mutedForeground }]}>
              View and manage active inventory counts
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
        </Pressable>

        <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              Recent Scans
            </Text>
          </View>

          {dashLoading ? (
            <View style={{ gap: 14 }}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={styles.scanRowSkeleton}>
                  <SkeletonLine width={120} height={14} />
                  <SkeletonLine width={70} height={12} style={{ marginTop: 6 }} />
                </View>
              ))}
            </View>
          ) : recentScans.length === 0 ? (
            <View style={styles.emptyState}>
              <Feather name="inbox" size={28} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                No scans yet. Tap "Scan Inventory" to get started.
              </Text>
            </View>
          ) : (
            recentScans.map((scan, i) => (
              <View
                key={scan.id}
                style={[
                  styles.scanRow,
                  i < recentScans.length - 1 && {
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  },
                ]}
              >
                <View style={[styles.scanIcon, { backgroundColor: colors.secondary }]}>
                  <Feather name="camera" size={14} color={colors.primary} />
                </View>
                <View style={styles.scanRowContent}>
                  <Text style={[styles.scanRowTitle, { color: colors.foreground }]} numberOfLines={1}>
                    {scan.sessionName ?? "Standalone scan"}
                  </Text>
                  <Text style={[styles.scanRowMeta, { color: colors.mutedForeground }]}>
                    {scan.frameCount} {scan.frameCount === 1 ? "frame" : "frames"} · {scan.itemCount} items · {timeAgo(scan.createdAt)}
                  </Text>
                </View>
                <Text style={[styles.scanTime, { color: colors.mutedForeground }]}>
                  {formatTime(scan.createdAt)}
                </Text>
              </View>
            ))
          )}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.scanBtn,
            {
              backgroundColor: colors.primary,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
          onPress={handleScan}
          testID="scan-inventory-button"
        >
          <Feather name="camera" size={22} color="#fff" />
          <Text style={styles.scanBtnText}>Scan Inventory</Text>
        </Pressable>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    backgroundColor: "#0A0A0A",
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logo: { width: 160, height: 52 },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 14 },

  greetingCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    gap: 4,
  },
  greetingText: {
    fontSize: 20,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
  },
  businessName: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    marginTop: 2,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  locationText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },

  inventoryCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  inventoryIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  inventoryCardContent: {
    flex: 1,
    gap: 3,
  },
  inventoryCardTitle: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  inventoryCardSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },

  sectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },

  scanRowSkeleton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyState: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 20,
  },
  scanRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  scanIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  scanRowContent: {
    flex: 1,
    gap: 3,
  },
  scanRowTitle: {
    fontSize: 14,
    fontWeight: "500",
    fontFamily: "Inter_500Medium",
  },
  scanRowMeta: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  scanTime: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },

  scanBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  scanBtnText: {
    fontSize: 16,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: "#fff",
  },
});
