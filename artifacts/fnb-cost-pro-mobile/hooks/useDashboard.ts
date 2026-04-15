import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

export interface RecentSession {
  id: string;
  name: string;
  status: "active" | "completed";
  startedAt: string;
  completedAt: string | null;
  itemsCounted: number;
  totalItems: number;
}

export interface DashboardData {
  businessName: string | null;
  locationName: string | null;
  userName: string | null;
  activeSessionCount: number;
  lastInventoryAt: string | null;
  varianceItemCount: number;
  recentSessions: RecentSession[];
}

interface ActiveSessionRaw {
  id: string;
  name: string;
  startedAt: string;
  locationId?: string | null;
  scanCount?: number;
}

export function useDashboard() {
  const { getToken, updateName } = useAuth();
  const { backendUrl, selectedLocationId } = useScan();
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const authHeader: Record<string, string> = token
        ? { Authorization: `Bearer ${token}` }
        : {};

      const locParam = selectedLocationId
        ? `?locationId=${encodeURIComponent(selectedLocationId)}`
        : "";

      const dashUrl = `${backendUrl}/api/mobile/dashboard${locParam}`;
      const sessionsUrl = `${backendUrl}/api/mobile/sessions/active${locParam}`;

      const [dashRes, sessionsRes] = await Promise.all([
        fetch(dashUrl, { headers: authHeader }).catch(() => null),
        fetch(sessionsUrl, { headers: authHeader }).catch(() => null),
      ]);

      let businessName: string | null = null;
      let locationName: string | null = null;
      let userName: string | null = null;
      let varianceItemCount = 0;

      if (dashRes?.ok) {
        const json = (await dashRes.json()) as Partial<DashboardData>;
        businessName = json.businessName ?? null;
        locationName = json.locationName ?? null;
        userName = json.userName ?? null;
        varianceItemCount = json.varianceItemCount ?? 0;
        if (userName) updateName(userName);
      } else {
        setError("Could not load dashboard.");
      }

      let activeSessions: ActiveSessionRaw[] = [];
      if (sessionsRes?.ok) {
        const sessionsJson = await sessionsRes.json();
        if (Array.isArray(sessionsJson)) {
          activeSessions = (sessionsJson as ActiveSessionRaw[]).sort(
            (a, b) =>
              new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
          );
        }
      }

      const recentSessions: RecentSession[] = activeSessions.map((s) => ({
        id: s.id,
        name: s.name,
        status: "active" as const,
        startedAt: s.startedAt,
        completedAt: null,
        itemsCounted: 0,
        totalItems: 0,
      }));

      setData({
        businessName,
        locationName,
        userName,
        activeSessionCount: activeSessions.length,
        lastInventoryAt: activeSessions[0]?.startedAt ?? null,
        varianceItemCount,
        recentSessions,
      });
    } catch {
      setError("Could not load dashboard.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, backendUrl, selectedLocationId, updateName]);

  useFocusEffect(
    useCallback(() => {
      fetchDashboard();
    }, [fetchDashboard])
  );

  return { data, isLoading, error, refetch: fetchDashboard };
}
