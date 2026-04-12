import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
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
import { useActiveSessions, type ActiveSession } from "@/hooks/useActiveSessions";
import { useDashboard, type DashboardScan } from "@/hooks/useDashboard";
import { useLocations } from "@/hooks/useLocations";
import { useSessionDetail } from "@/hooks/useSessionDetail";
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
    selectedSessionId,
    setSelectedSessionId,
    selectedLocationId,
    setSelectedLocationId,
  } = useScan();

  const { data: dashboard, isLoading: dashLoading, refetch: refetchDash } = useDashboard();
  const { locations, isLoading: locsLoading } = useLocations();

  const validLocationIds = useMemo(() => new Set(locations.map((l) => l.id)), [locations]);

  const effectiveLocationId = useMemo(() => {
    if (locsLoading || locations.length === 0) return undefined;
    if (selectedLocationId && validLocationIds.has(selectedLocationId)) {
      return selectedLocationId;
    }
    return locations[0]?.id;
  }, [locsLoading, locations, selectedLocationId, validLocationIds]);

  const { sessions, isLoading: sessLoading, refetch: refetchSessions } = useActiveSessions(effectiveLocationId);

  const [showPicker, setShowPicker] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const isLoading = dashLoading || sessLoading;

  const multiStore = locations.length > 1;
  const selectedLocation = locations.find((l) => l.id === selectedLocationId) ?? null;

  const { data: sessionDetail, isLoading: detailLoading, refetch: refetchDetail } = useSessionDetail(selectedSessionId ?? "");

  const [selectedGroupType, setSelectedGroupType] = useState<"category" | "location" | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(null);

  useEffect(() => {
    setSelectedGroupType(null);
    setSelectedGroupId(null);
    setSelectedGroupName(null);
    if (selectedSessionId) {
      refetchDetail();
    }
  }, [selectedSessionId]);

  useEffect(() => {
    if (locsLoading || locations.length === 0) return;
    if (!selectedLocationId || !validLocationIds.has(selectedLocationId)) {
      setSelectedLocationId(locations[0]!.id);
    }
  }, [locsLoading, locations, selectedLocationId, validLocationIds, setSelectedLocationId]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      refetchDash(),
      refetchSessions(),
      selectedSessionId ? refetchDetail() : Promise.resolve(),
    ]);
    setRefreshing(false);
  };

  const handleScan = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/camera");
  };

  const handlePickSession = (session: ActiveSession | null) => {
    setShowPicker(false);
    setSelectedSessionId(session?.id ?? null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/camera");
  };

  const handlePickLocation = async (locationId: string) => {
    setShowLocationPicker(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (locationId !== selectedLocationId) {
      setSelectedSessionId(null);
      await setSelectedLocationId(locationId);
    }
  };

  const handleSettings = () => {
    router.push("/settings");
  };

  const handleFilterPill = (groupType: "category" | "location", groupId: string, groupName: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedGroupType(groupType);
    setSelectedGroupId(groupId);
    setSelectedGroupName(groupName);
    const selSession = sessions.find((s) => s.id === selectedSessionId);
    router.push({
      pathname: "/session/count/[id]",
      params: {
        id: selectedSessionId ?? "",
        sessionName: selSession?.name ?? "",
        groupType,
        [groupType === "category" ? "categoryId" : "locationId"]: groupId,
        groupName,
      },
    });
  };

  const businessName = dashboard?.businessName;
  const locationName = selectedLocation?.name ?? dashboard?.locationName;
  const recentScans: DashboardScan[] = dashboard?.recentScans ?? [];

  const hasCategoryPills = (sessionDetail?.categories ?? []).length > 0;
  const hasLocationPills = (sessionDetail?.locations ?? []).length > 0;
  const hasAnyPills = hasCategoryPills || hasLocationPills;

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
          {isLoading ? (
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

        {multiStore && (
          <Pressable
            style={({ pressed }) => [
              styles.storeSwitcher,
              { borderColor: colors.primary, opacity: pressed ? 0.75 : 1 },
            ]}
            onPress={() => setShowLocationPicker(true)}
            testID="store-switcher"
          >
            <Feather name="map-pin" size={14} color={colors.primary} />
            <Text style={[styles.storeSwitcherText, { color: colors.primary }]} numberOfLines={1}>
              {selectedLocation?.name ?? "Select store"}
            </Text>
            <Feather name="chevron-down" size={14} color={colors.primary} style={{ marginLeft: "auto" }} />
          </Pressable>
        )}

        {sessLoading ? (
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.sectionHeader}>
              <SkeletonLine width={120} height={14} />
            </View>
            <SkeletonLine width="80%" height={40} style={{ margin: 12, borderRadius: 10 }} />
          </View>
        ) : sessions.length > 0 ? (() => {
          const selSession = sessions.find((s) => s.id === selectedSessionId) ?? null;
          return (
            <View style={[styles.sectionCard, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <View style={styles.activeDot} />
                  <Text style={[styles.sectionTitle, { color: "#92400E" }]}>
                    Active Sessions ({sessions.length})
                  </Text>
                </View>
              </View>

              <View style={styles.sessionDropdownWrap}>
                <View
                  style={[
                    styles.sessionDropdown,
                    { borderColor: selSession ? "#D97706" : "#FDE68A" },
                    selSession && styles.sessionDropdownSelected,
                  ]}
                >
                  <Pressable
                    style={({ pressed }) => [
                      styles.sessionDropdownMain,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setShowPicker(true);
                    }}
                    testID="session-dropdown"
                  >
                    <Feather
                      name={selSession ? "check-circle" : "layers"}
                      size={16}
                      color={selSession ? "#059669" : "#B45309"}
                    />
                    <Text
                      style={[
                        styles.sessionDropdownText,
                        { color: selSession ? "#78350F" : "#B45309" },
                      ]}
                      numberOfLines={1}
                    >
                      {selSession ? selSession.name : "Select a session…"}
                    </Text>
                  </Pressable>

                  {selSession ? (
                    <View style={styles.sessionDropdownActions}>
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          router.push({ pathname: "/session/[id]", params: { id: selSession.id } });
                        }}
                        testID={`session-detail-btn-${selSession.id}`}
                      >
                        <Feather name="bar-chart-2" size={16} color="#D97706" />
                      </Pressable>
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          setSelectedSessionId(null);
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        }}
                      >
                        <Feather name="x" size={16} color="#B45309" />
                      </Pressable>
                    </View>
                  ) : (
                    <Feather name="chevron-down" size={16} color="#B45309" />
                  )}
                </View>

                {selSession && (
                  <Text style={[styles.sessionDropdownMeta, { color: "#B45309" }]}>
                    Started {timeAgo(selSession.startedAt)}
                  </Text>
                )}
              </View>
            </View>
          );
        })() : null}

        {selectedSessionId && (
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.filterCardHeader}>
              <Feather name="layers" size={15} color={colors.primary} />
              <Text style={[styles.filterCardTitle, { color: colors.foreground }]}>
                Count by segment
              </Text>
              {detailLoading && (
                <ActivityIndicator size="small" color={colors.mutedForeground} style={{ marginLeft: "auto" }} />
              )}
            </View>

            {detailLoading ? (
              <View style={styles.pillSkeletonRow}>
                <SkeletonLine width={80} height={32} style={{ borderRadius: 20 }} />
                <SkeletonLine width={100} height={32} style={{ borderRadius: 20 }} />
                <SkeletonLine width={70} height={32} style={{ borderRadius: 20 }} />
              </View>
            ) : !hasAnyPills ? (
              <View style={styles.filterEmptyWrap}>
                <Text style={[styles.filterEmptyText, { color: colors.mutedForeground }]}>
                  No categories or locations configured for this session.
                </Text>
              </View>
            ) : (
              <View style={styles.pillGroupsWrap}>
                {hasCategoryPills && (
                  <View style={styles.pillGroupSection}>
                    <Text style={[styles.pillGroupLabel, { color: colors.mutedForeground }]}>
                      BY CATEGORY
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.pillRow}
                    >
                      {sessionDetail!.categories.map((cat) => {
                        const active = selectedGroupType === "category" && selectedGroupId === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            style={({ pressed }) => [
                              styles.pill,
                              active
                                ? styles.pillActive
                                : { backgroundColor: colors.secondary, borderColor: colors.border },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() => handleFilterPill("category", cat.id, cat.name)}
                            testID={`pill-cat-${cat.id}`}
                          >
                            <Feather
                              name="tag"
                              size={12}
                              color={active ? "#fff" : colors.mutedForeground}
                            />
                            <Text
                              style={[
                                styles.pillText,
                                { color: active ? "#fff" : colors.foreground },
                              ]}
                              numberOfLines={1}
                            >
                              {cat.name}
                            </Text>
                            {cat.itemCount > 0 && (
                              <View style={[styles.pillCount, { backgroundColor: active ? "rgba(255,255,255,0.25)" : colors.card }]}>
                                <Text style={[styles.pillCountText, { color: active ? "#fff" : colors.mutedForeground }]}>
                                  {cat.countedItems}/{cat.itemCount}
                                </Text>
                              </View>
                            )}
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {hasLocationPills && (
                  <View style={styles.pillGroupSection}>
                    <Text style={[styles.pillGroupLabel, { color: colors.mutedForeground }]}>
                      BY LOCATION
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.pillRow}
                    >
                      {sessionDetail!.locations.map((loc) => {
                        const active = selectedGroupType === "location" && selectedGroupId === loc.id;
                        return (
                          <Pressable
                            key={loc.id}
                            style={({ pressed }) => [
                              styles.pill,
                              active
                                ? styles.pillActive
                                : { backgroundColor: colors.secondary, borderColor: colors.border },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() => handleFilterPill("location", loc.id, loc.name)}
                            testID={`pill-loc-${loc.id}`}
                          >
                            <Feather
                              name="map-pin"
                              size={12}
                              color={active ? "#fff" : colors.mutedForeground}
                            />
                            <Text
                              style={[
                                styles.pillText,
                                { color: active ? "#fff" : colors.foreground },
                              ]}
                              numberOfLines={1}
                            >
                              {loc.name}
                            </Text>
                            {loc.itemCount > 0 && (
                              <View style={[styles.pillCount, { backgroundColor: active ? "rgba(255,255,255,0.25)" : colors.card }]}>
                                <Text style={[styles.pillCountText, { color: active ? "#fff" : colors.mutedForeground }]}>
                                  {loc.countedItems}/{loc.itemCount}
                                </Text>
                              </View>
                            )}
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}
          </View>
        )}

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
                No scans yet. Pick a segment above to start counting.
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

        {selectedGroupId ? (
          <Pressable
            style={({ pressed }) => [
              styles.scanBtn,
              { backgroundColor: "#D97706", opacity: pressed ? 0.75 : 1 },
            ]}
            onPress={handleScan}
            testID="scan-inventory-button"
          >
            <Feather name="camera" size={22} color="#fff" />
            <Text style={styles.scanBtnText}>
              Scan {selectedGroupName ?? "Segment"}
            </Text>
          </Pressable>
        ) : !selectedSessionId ? (
          <Pressable
            style={({ pressed }) => [
              styles.scanBtn,
              {
                backgroundColor: colors.primary,
                opacity: pressed || sessLoading ? 0.75 : 1,
              },
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push("/camera");
            }}
            disabled={sessLoading}
            testID="scan-inventory-button"
          >
            {sessLoading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Feather name="camera" size={22} color="#fff" />
            )}
            <Text style={styles.scanBtnText}>Scan Inventory</Text>
          </Pressable>
        ) : null}

      </ScrollView>

      {/* Session picker modal */}
      <Modal
        visible={showPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPicker(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowPicker(false)}>
          <Pressable style={[styles.modalSheet, { backgroundColor: colors.card }]}>
            <View style={styles.modalHandle} />
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Select Inventory Session
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.mutedForeground }]}>
              Choose a session to group this scan, or scan without one.
            </Text>

            <View style={styles.modalList}>
              {sessions.map((s, i) => (
                <Pressable
                  key={s.id}
                  style={({ pressed }) => [
                    styles.modalSessionRow,
                    { borderColor: colors.border },
                    i < sessions.length - 1 && { marginBottom: 10 },
                    pressed && { opacity: 0.75 },
                  ]}
                  onPress={() => handlePickSession(s)}
                  testID={`picker-session-${s.id}`}
                >
                  <View style={[styles.modalSessionIcon, { backgroundColor: "#FFFBEB" }]}>
                    <Feather name="layers" size={18} color="#D97706" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modalSessionName, { color: colors.foreground }]} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={[styles.modalSessionMeta, { color: colors.mutedForeground }]}>
                      {s.scanCount} {s.scanCount === 1 ? "scan" : "scans"} · started {timeAgo(s.startedAt)}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
                </Pressable>
              ))}
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.noSessionBtn,
                { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
              ]}
              onPress={() => handlePickSession(null)}
              testID="picker-no-session"
            >
              <Feather name="camera" size={18} color={colors.mutedForeground} />
              <Text style={[styles.noSessionText, { color: colors.mutedForeground }]}>
                Scan without a session
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Store / location picker modal */}
      <Modal
        visible={showLocationPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLocationPicker(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowLocationPicker(false)}>
          <Pressable style={[styles.modalSheet, { backgroundColor: colors.card }]}>
            <View style={styles.modalHandle} />
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Select Store
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.mutedForeground }]}>
              Switch between your store locations.
            </Text>

            <View style={styles.modalList}>
              {locations.map((loc, i) => {
                const isSelected = loc.id === selectedLocationId;
                return (
                  <Pressable
                    key={loc.id}
                    style={({ pressed }) => [
                      styles.modalSessionRow,
                      {
                        borderColor: isSelected ? colors.primary : colors.border,
                        backgroundColor: isSelected ? colors.secondary : "transparent",
                      },
                      i < locations.length - 1 && { marginBottom: 10 },
                      pressed && { opacity: 0.75 },
                    ]}
                    onPress={() => handlePickLocation(loc.id)}
                    testID={`picker-location-${loc.id}`}
                  >
                    <View style={[styles.modalSessionIcon, { backgroundColor: isSelected ? colors.primary + "22" : "#F3F4F6" }]}>
                      <Feather name="map-pin" size={18} color={isSelected ? colors.primary : colors.mutedForeground} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modalSessionName, { color: colors.foreground }]} numberOfLines={1}>
                        {loc.name}
                      </Text>
                    </View>
                    {isSelected && (
                      <Feather name="check" size={18} color={colors.primary} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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

  storeSwitcher: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "transparent",
  },
  storeSwitcherText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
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
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#10B981",
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  sectionHint: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },

  sessionDropdownWrap: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 6,
  },
  sessionDropdown: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: "#FFFBEB",
    gap: 8,
  },
  sessionDropdownSelected: {
    backgroundColor: "#FEF9EE",
  },
  sessionDropdownMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sessionDropdownText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  sessionDropdownActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  sessionDropdownMeta: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    paddingHorizontal: 4,
  },

  filterCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  filterCardTitle: {
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  pillSkeletonRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  filterEmptyWrap: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  filterEmptyText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
  },
  pillGroupsWrap: {
    gap: 12,
    paddingBottom: 14,
  },
  pillGroupSection: {
    gap: 6,
  },
  pillGroupLabel: {
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
    paddingHorizontal: 16,
  },
  pillRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pillActive: {
    backgroundColor: "#1B4332",
    borderColor: "#1B4332",
  },
  pillText: {
    fontSize: 13,
    fontWeight: "500",
    fontFamily: "Inter_500Medium",
    maxWidth: 120,
  },
  pillCount: {
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1,
    marginLeft: 2,
  },
  pillCountText: {
    fontSize: 10,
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

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingTop: 16,
    gap: 8,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E5E7EB",
    alignSelf: "center",
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
  },
  modalSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 19,
    marginBottom: 8,
  },
  modalList: {
    gap: 2,
  },
  modalSessionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  modalSessionIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSessionName: {
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  modalSessionMeta: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  noSessionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 14,
    marginTop: 8,
  },
  noSessionText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    fontWeight: "500",
  },
});
