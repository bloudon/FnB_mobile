import { useCallback, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

export interface SessionCategory {
  id: string;
  name: string;
  itemCount: number;
  countedItems: number;
  value: number;
}

export interface SessionLocation {
  id: string;
  name: string;
  itemCount: number;
  countedItems: number;
  value: number;
}

export interface SessionDetail {
  id: string;
  name: string;
  startedAt: string;
  totalItems: number;
  countedItems: number;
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
    countedItems: num(raw.countedItems ?? raw.counted_items),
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
    countedItems: num(raw.countedItems ?? raw.counted_items ?? raw.itemsCounted ?? raw.items_counted),
    totalValue: num(raw.totalValue ?? raw.total_value),
    categories,
    locations,
  };
}

function unwrap(json: unknown): Record<string, unknown> {
  if (json !== null && typeof json === "object" && !Array.isArray(json)) {
    const obj = json as Record<string, unknown>;
    if (
      typeof obj.data === "object" &&
      obj.data !== null &&
      !Array.isArray(obj.data)
    ) {
      return obj.data as Record<string, unknown>;
    }
    return obj;
  }
  return {};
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
        const json = (await res.json()) as unknown;
        setData(normalizeSessionDetail(unwrap(json)));
      } else {
        setError(`Could not load session details. (${res.status})`);
      }
    } catch {
      setError("Could not load session details.");
    } finally {
      setIsLoading(false);
    }
  }, [getToken, backendUrl, sessionId]);

  return { data, isLoading, error, refetch: fetch_ };
}
