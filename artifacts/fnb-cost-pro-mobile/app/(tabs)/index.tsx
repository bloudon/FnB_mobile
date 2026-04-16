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

function formatSessionName(name: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(name)) {
    const [year, month, day] = name.split("-").map(Number);
    const d = new Date(year, month - 1, day);
    const monthStr = d.toLocaleString("default", { month: "long" });
    const suffix =
      day === 1 || day === 21 || day === 31 ? "st"
      : day === 2 || day === 22 ? "nd"
      : day === 3 || day === 23 ? "rd"
      : "th";
    return `${monthStr} ${day}${suffix}, ${year}`;
  }
  return name;
}

function formatMoney(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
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
  const [currentSessionIdx, setCurrentSessionIdx] = useState(0);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  // Reset pager index when sessions change
  useEffect(() => {
    setCurrentSessionIdx(0);
  }, [dashboard?.activeSessionCount]);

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

  const handleResumeSession = (sessionId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push({ pathname: "/inventory-web", params: { targetPath: `count/${sessionId}` } });
  };

  const handleViewAll = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/inventory-web");
  };

  const handleOpenLocation = (sessionId: string, locationId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/inventory-web",
      params: { targetPath: `count/${sessionId}`, locationId },
    });
  };

  const userName = dashboard?.userName ?? user?.name;
  const businessName = dashboard?.businessName ?? null;
  const locationName = dashboard?.locationName ?? null;
  const activeSessionCount = dashboard?.activeSessionCount ?? 0;
  const sessions: RecentSession[] = dashboard?.recentSessions ?? [];

  const locationLine =
    businessName && locationName
      ? `${businessName} · ${locationName}`
      : businessName
      ? businessName
      : null;

  const currentSession = sessions[currentSessionIdx] ?? null;

  const goToPrev = () => {
    Haptics.selectionAsync();
    setCurrentSessionIdx((i) => Math.max(0, i - 1));
  };
  const goToNext = () => {
    Haptics.selectionAsync();
    setCurrentSessionIdx((i) => Math.min(sessions.length - 1, i + 1));
  };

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
        {/* ── Greeting area ── */}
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

        {/* ── Start New Inventory ── */}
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
            <Text style={[styles.actionTitle, { color: "#14532D" }]}>Start New Inventory</Text>
            <Text style={[styles.actionSubtitle, { color: "#166534" }]}>
              Begin a fresh inventory count
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color="#14532D" />
        </Pressable>

        {/* ── Active Sessions section ── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            Active Sessions
            {!dashLoading && activeSessionCount > 0 ? ` (${activeSessionCount})` : ""}
          </Text>
          {!dashLoading && activeSessionCount > 0 && (
            <Pressable onPress={handleViewAll} hitSlop={8}>
              <Text style={[styles.viewAllLink, { color: colors.primary }]}>View All</Text>
            </Pressable>
          )}
        </View>

        {/* Loading skeleton */}
        {dashLoading ? (
          <View style={[styles.sessionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.sessionCardHeader}>
              <SkeletonLine width="45%" height={16} />
            </View>
            <SkeletonLine width="70%" height={13} style={{ marginTop: 6 }} />
            <View style={[styles.divider, { backgroundColor: colors.border, marginVertical: 14 }]} />
            <SkeletonLine width="100%" height={13} style={{ marginBottom: 8 }} />
            <SkeletonLine width="100%" height={13} style={{ marginBottom: 8 }} />
            <SkeletonLine width="75%" height={13} />
          </View>

        ) : activeSessionCount === 0 ? (
          /* Empty state */
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No active sessions
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              Tap "Start New Inventory" to begin a count.
            </Text>
          </View>

        ) : currentSession ? (
          /* Session paging card */
          <View style={[styles.sessionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Header row: date + power badge */}
            <View style={styles.sessionCardHeader}>
              <Text style={[styles.sessionCardDate, { color: colors.foreground }]} numberOfLines={1}>
                {formatSessionName(currentSession.name)}
              </Text>
              {currentSession.isPowerSession && (
                <View style={styles.powerBadge}>
                  <Text style={styles.powerBadgeText}>★ Power</Text>
                </View>
              )}
            </View>

            {/* Subtitle line */}
            <Text style={[styles.sessionCardSubtitle, { color: colors.mutedForeground }]}>
              {locationName ?? businessName ?? "Store"}
              {" · "}
              {currentSession.totalItems} item{currentSession.totalItems === 1 ? "" : "s"}
              {" · "}
              ${formatMoney(currentSession.totalValue)}
            </Text>

            {/* Divider */}
            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* Location rows */}
            {currentSession.locations.length > 0 ? (
              currentSession.locations.map((loc) => {
                const pct = loc.itemCount > 0
                  ? Math.min(1, loc.countedItems / loc.itemCount)
                  : 0;
                const done = loc.itemCount > 0 && loc.countedItems >= loc.itemCount;
                return (
                  <Pressable
                    key={loc.id}
                    style={({ pressed }) => [styles.locationRow, pressed && { opacity: 0.6 }]}
                    onPress={() => handleOpenLocation(currentSession.id, loc.id)}
                    hitSlop={4}
                  >
                    <View style={styles.locationRowMain}>
                      <View style={styles.locationRowTop}>
                        <Text
                          style={[styles.locationName, { color: colors.foreground }]}
                          numberOfLines={1}
                        >
                          {loc.name}
                        </Text>
                        <Text style={[styles.locationValue, { color: colors.foreground }]}>
                          ${formatMoney(loc.value)}
                        </Text>
                        <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
                      </View>
                      <View style={styles.locationRowBottom}>
                        <Text style={[styles.locationCounted, { color: colors.mutedForeground }]}>
                          {loc.countedItems} / {loc.itemCount} counted
                        </Text>
                      </View>
                      <View style={[styles.locationProgressTrack, { backgroundColor: colors.border }]}>
                        <View
                          style={[
                            styles.locationProgressFill,
                            {
                              flex: pct,
                              backgroundColor: done ? colors.primary : "#D97706",
                            },
                          ]}
                        />
                        <View style={{ flex: 1 - pct }} />
                      </View>
                    </View>
                  </Pressable>
                );
              })
            ) : (
              <Text style={[styles.locationNoData, { color: colors.mutedForeground }]}>
                No location data yet
              </Text>
            )}

            {/* Footer row: Resume button + dot pager */}
            <View style={styles.sessionCardFooter}>
              <Pressable
                style={({ pressed }) => [
                  styles.resumeBtn,
                  { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                ]}
                onPress={() => handleResumeSession(currentSession.id)}
                testID="resume-session-button"
              >
                <Text style={styles.resumeBtnText}>Resume</Text>
                <Feather name="arrow-right" size={14} color="#fff" />
              </Pressable>

              {sessions.length > 1 && (
                <View style={styles.pagerRow}>
                  <Pressable
                    onPress={goToPrev}
                    disabled={currentSessionIdx === 0}
                    hitSlop={10}
                    style={{ opacity: currentSessionIdx === 0 ? 0.3 : 1 }}
                  >
                    <Feather name="chevron-left" size={18} color={colors.mutedForeground} />
                  </Pressable>
                  <View style={styles.dotRow}>
                    {sessions.map((_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.dot,
                          {
                            backgroundColor:
                              i === currentSessionIdx ? colors.primary : colors.border,
                          },
                        ]}
                      />
                    ))}
                  </View>
                  <Pressable
                    onPress={goToNext}
                    disabled={currentSessionIdx === sessions.length - 1}
                    hitSlop={10}
                    style={{ opacity: currentSessionIdx === sessions.length - 1 ? 0.3 : 1 }}
                  >
                    <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        ) : null}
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

  // Session paging card
  sessionCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 0,
  },
  sessionCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  sessionCardDate: {
    fontSize: 16,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    flex: 1,
    marginRight: 8,
  },
  powerBadge: {
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  powerBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: "#92400E",
  },
  sessionCardSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginBottom: 12,
    lineHeight: 19,
  },
  divider: {
    height: 1,
    marginBottom: 12,
  },

  // Location rows
  locationRow: {
    paddingVertical: 7,
  },
  locationRowMain: {
    gap: 3,
  },
  locationRowTop: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  locationRowBottom: {
    flexDirection: "row",
    alignItems: "center",
  },
  locationName: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    fontWeight: "500",
    lineHeight: 20,
  },
  locationValue: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    fontWeight: "600",
    flexShrink: 0,
  },
  locationCounted: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    lineHeight: 17,
  },
  locationProgressTrack: {
    height: 3,
    borderRadius: 2,
    flexDirection: "row",
    overflow: "hidden",
    marginTop: 4,
  },
  locationProgressFill: {
    borderRadius: 2,
  },
  locationNoData: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    paddingVertical: 8,
  },

  // Footer: Resume + pager
  sessionCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    gap: 12,
  },
  resumeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  resumeBtnText: {
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },
  pagerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  // Empty state
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 20,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 19,
  },
});
