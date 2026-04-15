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
      const url = selectedLocationId
        ? `${backendUrl}/api/mobile/dashboard?locationId=${encodeURIComponent(selectedLocationId)}`
        : `${backendUrl}/api/mobile/dashboard`;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as DashboardData;
        setData({
          businessName: json.businessName ?? null,
          locationName: json.locationName ?? null,
          userName: json.userName ?? null,
          activeSessionCount: json.activeSessionCount ?? 0,
          lastInventoryAt: json.lastInventoryAt ?? null,
          varianceItemCount: json.varianceItemCount ?? 0,
          recentSessions: Array.isArray(json.recentSessions) ? json.recentSessions : [],
        });
        if (json.userName) {
          updateName(json.userName);
        }
      } else {
        setError("Could not load dashboard.");
      }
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
