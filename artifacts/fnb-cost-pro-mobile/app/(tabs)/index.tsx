import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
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
import { useActiveSessions } from "@/hooks/useActiveSessions";
import { useColors } from "@/hooks/useColors";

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

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function firstName(name?: string | null): string {
  if (!name) return "";
  return name.trim().split(/\s+/)[0];
}

function SkeletonBlock({ width, height }: { width: number | `${number}%`; height: number }) {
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
      style={{ width, height, borderRadius: 8, backgroundColor: "#E5E7EB", opacity: anim }}
    />
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { setSelectedSessionId } = useScan();
  const { sessions, isLoading, refetch } = useActiveSessions();
  const [refreshing, setRefreshing] = useState(false);
  const scanningRef = useRef(false);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const handleScan = useCallback(() => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedSessionId(null);
    scanningRef.current = false;
    router.push("/camera");
  }, [setSelectedSessionId]);

  const handleSessionPress = useCallback(
    (id: string) => {
      Haptics.selectionAsync();
      setSelectedSessionId(id);
      router.push(`/session/${id}`);
    },
    [setSelectedSessionId]
  );

  const name = firstName(user?.name) || firstName(user?.email);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPad + 24 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header greeting */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.greetLabel, { color: colors.mutedForeground }]}>
              {greeting()}{name ? "," : ""}
            </Text>
            {name ? (
              <Text style={[styles.greetName, { color: colors.text }]}>{name}</Text>
            ) : null}
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.scanBtn,
              { backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1 },
            ]}
            onPress={handleScan}
            testID="home-scan-btn"
          >
            <Feather name="camera" size={18} color="#fff" />
            <Text style={styles.scanBtnText}>Scan</Text>
          </Pressable>
        </View>

        {/* Active sessions */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Active Sessions
        </Text>

        {isLoading && !refreshing ? (
          <View style={styles.skeletonList}>
            {[0, 1, 2].map((i) => (
              <View
                key={i}
                style={[styles.skeletonCard, { backgroundColor: colors.card }]}
              >
                <SkeletonBlock width="60%" height={16} />
                <SkeletonBlock width="40%" height={13} />
              </View>
            ))}
          </View>
        ) : sessions.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Feather name="inbox" size={32} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No active sessions
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
              Start a session in the Inventory tab, then come back to scan.
            </Text>
          </View>
        ) : (
          <View style={styles.sessionList}>
            {sessions.map((session) => (
              <Pressable
                key={session.id}
                style={({ pressed }) => [
                  styles.sessionCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
                onPress={() => handleSessionPress(session.id)}
                testID={`session-card-${session.id}`}
              >
                <View style={styles.sessionCardLeft}>
                  <View
                    style={[styles.sessionDot, { backgroundColor: colors.success }]}
                  />
                  <View style={styles.sessionInfo}>
                    <Text
                      style={[styles.sessionName, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {session.name}
                    </Text>
                    <Text
                      style={[styles.sessionMeta, { color: colors.mutedForeground }]}
                    >
                      {timeAgo(session.startedAt)} ·{" "}
                      {session.scanCount} scan{session.scanCount !== 1 ? "s" : ""}
                    </Text>
                  </View>
                </View>
                <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
              </Pressable>
            ))}
          </View>
        )}

        {/* Quick actions */}
        <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 28 }]}>
          Quick Actions
        </Text>
        <View style={styles.actionRow}>
          <Pressable
            style={({ pressed }) => [
              styles.actionCard,
              { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
            ]}
            onPress={() => router.push("/inventory-web")}
            testID="home-inventory-btn"
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.secondary }]}>
              <Feather name="list" size={22} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Inventory</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.actionCard,
              { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
            ]}
            onPress={handleScan}
            testID="home-scan-action-btn"
          >
            <View style={[styles.actionIcon, { backgroundColor: "#FEF3C7" }]}>
              <Feather name="camera" size={22} color={colors.accent} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Scan Item</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.actionCard,
              { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
            ]}
            onPress={() => router.push("/settings")}
            testID="home-settings-btn"
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.muted }]}>
              <Feather name="settings" size={22} color={colors.mutedForeground} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Settings</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  greetLabel: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  greetName: {
    fontSize: 24,
    fontFamily: "Inter_700Bold",
    marginTop: 2,
  },
  scanBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  scanBtnText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  skeletonList: {
    gap: 10,
  },
  skeletonCard: {
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  emptyCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  emptyDesc: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 20,
  },
  sessionList: {
    gap: 10,
  },
  sessionCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  sessionCardLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  sessionDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  sessionInfo: {
    flex: 1,
    gap: 3,
  },
  sessionName: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  sessionMeta: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    gap: 10,
  },
  actionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
});
