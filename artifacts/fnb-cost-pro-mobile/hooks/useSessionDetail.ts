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

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) || fallback : fallback;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function normalizeGroup(raw: Record<string, unknown>): SessionCategory | SessionLocation {
  return {
    id: str(raw.id),
    name: str(raw.name),
    itemCount: num(raw.itemCount ?? raw.item_count ?? raw.count),
    value: num(raw.value ?? raw.totalValue ?? raw.total_value),
  };
}

function normalizeSessionDetail(raw: Record<string, unknown>): SessionDetail {
  const categories = Array.isArray(raw.categories)
    ? (raw.categories as Record<string, unknown>[]).map(normalizeGroup)
    : [];
  const locations = Array.isArray(raw.locations)
    ? (raw.locations as Record<string, unknown>[]).map(normalizeGroup)
    : [];

  return {
    id: str(raw.id),
    name: str(raw.name),
    startedAt: str(raw.startedAt ?? raw.started_at ?? raw.createdAt ?? raw.created_at),
    totalItems: num(raw.totalItems ?? raw.total_items ?? raw.itemCount ?? raw.item_count),
    totalValue: num(raw.totalValue ?? raw.total_value),
    categories,
    locations,
  };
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
        const json = (await res.json()) as Record<string, unknown>;
        if (__DEV__) {
          console.log("[useSessionDetail] raw response:", JSON.stringify(json));
        }
        setData(normalizeSessionDetail(json));
      } else {
        const status = res.status;
        setError(`Could not load session details. (${status})`);
      }
    } catch (e) {
      if (__DEV__) console.warn("[useSessionDetail] fetch error:", e);
      setError("Could not load session details.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, backendUrl, sessionId]);

  return { data, isLoading, error, refetch: fetch_ };
}
