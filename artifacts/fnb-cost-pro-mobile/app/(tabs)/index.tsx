import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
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
import { useDashboard, type RecentSession } from "@/hooks/useDashboard";
import { useColors } from "@/hooks/useColors";

const logo = require("../../assets/images/fnb-logo.png");

function toProperCase(str: string): string {
  return str.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function initials(name?: string | null, email?: string | null): string {
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0][0].toUpperCase();
  }
  if (email?.trim()) return email[0].toUpperCase();
  return "?";
}

function greeting(name?: string | null): string {
  const hour = new Date().getHours();
  const part = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  const raw = name?.trim().split(/\s+/)[0];
  if (!raw) return `Good ${part}`;
  return `Good ${part}, ${toProperCase(raw)}`;
}

function formatSessionTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
  } catch {
    return "";
  }
}

function relativeDay(iso: string): string {
  try {
    const now = new Date();
    const d = new Date(iso);
    const diffMs = now.getTime() - d.getTime();
    const diffDays = Math.floor(diffMs / 86_400_000);
    if (diffDays <= 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays} days ago`;
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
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
      style={[{ width, height, borderRadius: 6, backgroundColor: "#E5E7EB", opacity: anim }, style]}
    />
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data: dashboard, isLoading: dashLoading, refetch: refetchDash } = useDashboard();
  const [refreshing, setRefreshing] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const onRefresh = async () => {
    setRefreshing(true);
    await refetchDash();
    setRefreshing(false);
  };

  const handleSettings = () => router.push("/settings");
  const handleStartNewInventory = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push({ pathname: "/inventory-web", params: { targetPath: "new-count" } });
  };
  const handleOpenInventory = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/inventory-web");
  };

  const userName = dashboard?.userName ?? user?.name;
  const businessName = dashboard?.businessName ?? null;
  const locationName = dashboard?.locationName ?? null;
  const activeSessionCount = dashboard?.activeSessionCount ?? 0;
  const lastInventoryAt = dashboard?.lastInventoryAt ?? null;
  const varianceItemCount = dashboard?.varianceItemCount ?? 0;
  const recentSessions: RecentSession[] = dashboard?.recentSessions ?? [];

  const locationLine =
    businessName && locationName
      ? `${businessName} · ${locationName}`
      : businessName
      ? businessName
      : null;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Dark top header */}
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <View style={styles.headerRow}>
          <Image source={logo} style={styles.logo} resizeMode="contain" />
          <Pressable
            style={styles.avatarBtn}
            onPress={handleSettings}
            testID="settings-button"
          >
            <Text style={styles.avatarText}>
              {initials(dashboard?.userName ?? user?.name, user?.email)}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad + 32 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* ── Greeting area (borderless) ── */}
        <View style={styles.greetingArea}>
          <Text style={[styles.greetingText, { color: colors.foreground }]}>
            {greeting(userName)} 👋
          </Text>
          {dashLoading ? (
            <SkeletonLine width="55%" height={15} style={{ marginTop: 6 }} />
          ) : locationLine ? (
            <Text style={[styles.greetingSubtitle, { color: colors.mutedForeground }]}>
              {locationLine}
            </Text>
          ) : null}
        </View>

        {/* ── Action card: Start New Inventory ── */}
        <Pressable
          style={({ pressed }) => [
            styles.actionCardGreen,
            { opacity: pressed ? 0.85 : 1 },
          ]}
          onPress={handleStartNewInventory}
          testID="start-inventory-button"
        >
          <View style={styles.actionIconWrapGreen}>
            <Text style={styles.actionIconText}>📋</Text>
          </View>
          <View style={styles.actionContent}>
            <Text style={[styles.actionTitle, { color: "#14532D" }]}>
              Start New Inventory
            </Text>
            <Text style={[styles.actionSubtitle, { color: "#166534" }]}>
              Begin a fresh inventory count
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color="#14532D" />
        </Pressable>

        {/* ── Action card: Resume Active Count (conditional) ── */}
        {dashLoading ? (
          <View style={[styles.actionCardWhite, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <SkeletonLine width={40} height={40} style={{ borderRadius: 12 }} />
            <View style={[styles.actionContent, { gap: 6 }]}>
              <SkeletonLine width="55%" height={15} />
              <SkeletonLine width="35%" height={12} />
            </View>
          </View>
        ) : activeSessionCount > 0 ? (
          <Pressable
            style={({ pressed }) => [
              styles.actionCardWhite,
              { borderColor: colors.border, backgroundColor: colors.card, opacity: pressed ? 0.85 : 1 },
            ]}
            onPress={handleOpenInventory}
            testID="resume-count-button"
          >
            <View style={[styles.actionIconWrapWhite, { backgroundColor: "#FEF9C3" }]}>
              <Feather name="refresh-cw" size={20} color="#92400E" />
            </View>
            <View style={styles.actionContent}>
              <Text style={[styles.actionTitle, { color: colors.foreground }]}>
                Resume Active Count
              </Text>
              <Text style={[styles.actionSubtitle, { color: colors.mutedForeground }]}>
                {activeSessionCount} Active Session{activeSessionCount === 1 ? "" : "s"}
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
          </Pressable>
        ) : null}

        {/* ── Today's Overview ── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Today's Overview</Text>
        </View>

        {dashLoading ? (
          <View style={[styles.overviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <SkeletonLine width="50%" height={16} />
            <SkeletonLine width="75%" height={13} style={{ marginTop: 8 }} />
            <SkeletonLine width="60%" height={13} style={{ marginTop: 6 }} />
          </View>
        ) : (
          <View style={[styles.overviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.overviewTitle, { color: colors.foreground }]}>
              {activeSessionCount} Active Session{activeSessionCount === 1 ? "" : "s"}
            </Text>
            {lastInventoryAt && (
              <View style={styles.bulletRow}>
                <View style={[styles.bulletDot, { backgroundColor: colors.mutedForeground }]} />
                <Text style={[styles.bulletText, { color: colors.mutedForeground }]}>
                  Last Inventory: {relativeDay(lastInventoryAt)} @ {formatSessionTime(lastInventoryAt)}
                </Text>
              </View>
            )}
            {varianceItemCount > 0 && (
              <View style={styles.bulletRow}>
                <View style={[styles.bulletSquare, { backgroundColor: "#1B4332" }]} />
                <Text style={[styles.bulletText, { color: "#1B4332", fontWeight: "600" }]}>
                  Variance Alert: {varianceItemCount} item{varianceItemCount === 1 ? "" : "s"}
                </Text>
              </View>
            )}
            {!lastInventoryAt && activeSessionCount === 0 && (
              <Text style={[styles.bulletText, { color: colors.mutedForeground, marginTop: 2 }]}>
                No inventory sessions yet.
              </Text>
            )}
          </View>
        )}

        {/* Variance alert card */}
        {!dashLoading && varianceItemCount > 0 && lastInventoryAt && (
          <View style={[styles.varianceCard, { borderColor: "#FCD34D", backgroundColor: "#FFFBEB" }]}>
            <Text style={[styles.overviewTitle, { color: "#92400E" }]}>
              Variance Alert ⚠
            </Text>
            <View style={styles.bulletRow}>
              <View style={[styles.bulletDot, { backgroundColor: "#B45309" }]} />
              <Text style={[styles.bulletText, { color: "#92400E" }]}>
                Last Inventory: {varianceItemCount} item{varianceItemCount === 1 ? "" : "s"} — {relativeDay(lastInventoryAt)} @ {formatSessionTime(lastInventoryAt)}
              </Text>
            </View>
          </View>
        )}

        {/* ── Recent Counts ── */}
        {!dashLoading && recentSessions.length > 0 && (
          <>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Recent Counts</Text>
              <Pressable onPress={handleOpenInventory} hitSlop={8}>
                <Text style={[styles.viewAllLink, { color: colors.primary }]}>View All</Text>
              </Pressable>
            </View>

            <View style={[styles.recentCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {recentSessions.slice(0, 3).map((session, idx) => (
                <Pressable
                  key={session.id}
                  style={({ pressed }) => [
                    styles.sessionRow,
                    idx < Math.min(recentSessions.length, 3) - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.border,
                    },
                    { opacity: pressed ? 0.75 : 1 },
                  ]}
                  onPress={handleOpenInventory}
                >
                  <View style={styles.sessionRowLeft}>
                    <View
                      style={[
                        styles.sessionStatusDot,
                        {
                          backgroundColor:
                            session.status === "active" ? "#22C55E" : colors.mutedForeground,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.sessionRowContent}>
                    <Text
                      style={[styles.sessionRowTitle, { color: colors.foreground }]}
                      numberOfLines={1}
                    >
                      {session.name}{" "}
                      <Text style={{ color: colors.mutedForeground, fontWeight: "400" }}>
                        – {session.status === "active" ? "In Progress" : "Completed"}
                      </Text>
                    </Text>
                    <Text style={[styles.sessionRowMeta, { color: colors.mutedForeground }]}>
                      {relativeDay(session.startedAt)} @ {formatSessionTime(session.startedAt)} ·{" "}
                      {session.itemsCounted} item{session.itemsCounted === 1 ? "" : "s"} counted
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
                </Pressable>
              ))}
            </View>

            <Pressable
              style={({ pressed }) => [styles.viewAllRow, { opacity: pressed ? 0.7 : 1 }]}
              onPress={handleOpenInventory}
            >
              <Text style={[styles.viewAllLink, { color: colors.primary }]}>View All Counts</Text>
              <Feather name="chevron-right" size={14} color={colors.primary} />
            </Pressable>
          </>
        )}

        {dashLoading && (
          <View style={{ gap: 14 }}>
            <View style={styles.sectionHeader}>
              <SkeletonLine width="35%" height={14} />
            </View>
            <View style={[styles.recentCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {[1, 2, 3].map((i) => (
                <View key={i} style={[styles.sessionRow, i < 3 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
                  <SkeletonLine width={8} height={8} style={{ borderRadius: 4 }} />
                  <View style={[styles.sessionRowContent, { gap: 6 }]}>
                    <SkeletonLine width="65%" height={14} />
                    <SkeletonLine width="45%" height={12} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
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
  avatarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#1B4332",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.25)",
  },
  avatarText: {
    fontSize: 15,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: "#fff",
    letterSpacing: 0.5,
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 12 },

  greetingArea: {
    paddingVertical: 4,
    gap: 4,
  },
  greetingText: {
    fontSize: 22,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    lineHeight: 30,
  },
  greetingSubtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },

  actionCardGreen: {
    backgroundColor: "#DCFCE7",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  actionCardWhite: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  actionIconWrapGreen: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#86EFAC",
    alignItems: "center",
    justifyContent: "center",
  },
  actionIconText: {
    fontSize: 22,
    color: "#14532D",
    fontWeight: "700",
  },
  actionIconWrapWhite: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  actionContent: {
    flex: 1,
    gap: 3,
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  actionSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },

  sectionHeader: {
    marginTop: 4,
    marginBottom: 2,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  viewAllLink: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    fontWeight: "600",
  },

  overviewCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  overviewTitle: {
    fontSize: 15,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    marginBottom: 2,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bulletDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  bulletSquare: {
    width: 8,
    height: 8,
    borderRadius: 2,
    flexShrink: 0,
  },
  bulletText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    flex: 1,
    lineHeight: 18,
  },

  varianceCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 16,
    gap: 8,
  },

  recentCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
  },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  sessionRowLeft: {
    alignItems: "center",
    justifyContent: "center",
    width: 12,
  },
  sessionStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sessionRowContent: {
    flex: 1,
    gap: 3,
  },
  sessionRowTitle: {
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    lineHeight: 20,
  },
  sessionRowMeta: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    lineHeight: 17,
  },

  viewAllRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    paddingVertical: 4,
  },
});
