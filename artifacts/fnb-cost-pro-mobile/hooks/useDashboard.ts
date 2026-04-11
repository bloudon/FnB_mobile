import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

export interface DashboardScan {
  id: string;
  createdAt: string;
  frameCount: number;
  itemCount: number;
  sessionId: string | null;
  sessionName: string | null;
}

export interface DashboardData {
  businessName: string;
  locationName: string | null;
  recentScans: DashboardScan[];
}

export function useDashboard() {
  const { getToken } = useAuth();
  const { backendUrl } = useScan();
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${backendUrl}/api/mobile/dashboard`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as DashboardData;
        setData(json);
      } else {
        setError("Could not load dashboard.");
      }
    } catch {
      setError("Could not load dashboard.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, backendUrl]);

  useFocusEffect(
    useCallback(() => {
      fetchDashboard();
    }, [fetchDashboard])
  );

  return { data, isLoading, error, refetch: fetchDashboard };
}
