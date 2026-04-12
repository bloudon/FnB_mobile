import { useCallback, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

export interface SessionCategory {
  id: string;
  name: string;
  itemCount: number;
  value: number;
}

export interface SessionLocation {
  id: string;
  name: string;
  itemCount: number;
  value: number;
}

export interface SessionDetail {
  id: string;
  name: string;
  startedAt: string;
  totalItems: number;
  totalValue: number;
  categories: SessionCategory[];
  locations: SessionLocation[];
}

export function useSessionDetail(sessionId: string) {
  const { getToken } = useAuth();
  const { backendUrl } = useScan();
  const [data, setData] = useState<SessionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetch_ = useCallback(async () => {
    if (!sessionId) return;
    setIsLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${backendUrl}/api/mobile/sessions/${sessionId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as SessionDetail;
        setData(json);
      } else {
        setError("Could not load session details.");
      }
    } catch {
      setError("Could not load session details.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, backendUrl, sessionId]);

  return { data, isLoading, error, refetch: fetch_ };
}
