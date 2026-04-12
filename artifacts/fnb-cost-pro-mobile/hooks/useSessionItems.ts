import { useCallback, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

export interface SessionItem {
  id: string;
  name: string;
  quantity: number;
  unit: string | null;
  value: number;
  categoryName: string | null;
  locationName: string | null;
}

export function useSessionItems(
  sessionId: string,
  filter: { categoryId?: string; locationId?: string }
) {
  const { getToken } = useAuth();
  const { backendUrl } = useScan();
  const [items, setItems] = useState<SessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetch_ = useCallback(async () => {
    if (!sessionId) return;
    setIsLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      if (filter.categoryId) params.set("categoryId", filter.categoryId);
      if (filter.locationId) params.set("locationId", filter.locationId);
      const url = `${backendUrl}/api/mobile/sessions/${sessionId}/items?${params.toString()}`;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as unknown;
        setItems(Array.isArray(json) ? (json as SessionItem[]) : []);
      } else {
        setError("Could not load items.");
      }
    } catch {
      setError("Could not load items.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, backendUrl, sessionId, filter.categoryId, filter.locationId]);

  return { items, isLoading, error, refetch: fetch_ };
}
