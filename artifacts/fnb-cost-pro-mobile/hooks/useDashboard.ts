import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

export interface SessionLocation {
  id: string;
  name: string;
  itemCount: number;
  countedItems: number;
  value: number;
}

export interface RecentSession {
  id: string;
  name: string;
  status: "active" | "completed";
  startedAt: string;
  completedAt: string | null;
  isPowerSession: boolean;
  scanCount: number;
  totalItems: number;
  totalValue: number;
  locations: SessionLocation[];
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
  isPowerSession?: boolean;
  scanCount?: number;
  completedAt?: string | null;
}

function num(v: unknown, fallback = 0): number {
  if (typeof v === "number") return isNaN(v) ? fallback : v;
  if (typeof v === "string") { const n = parseFloat(v); return isNaN(n) ? fallback : n; }
  return fallback;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function normalizeLocations(
  raw: unknown[],
  countedByLocation?: Map<string, number>
): SessionLocation[] {
  return raw
    .filter((l) => l !== null && typeof l === "object")
    .map((l) => {
      const loc = l as Record<string, unknown>;
      const id = str(loc.id);
      // Prefer client-computed countedItems (from inventory endpoint) because
      // the production API does not include this field per location.
      const countedItems =
        countedByLocation?.get(id) ??
        num(loc.countedItems ?? loc.counted_items);
      return {
        id,
        name: str(loc.name),
        itemCount: num(loc.itemCount ?? loc.item_count ?? loc.count),
        countedItems,
        value: num(loc.value ?? loc.totalValue ?? loc.total_value),
      };
    });
}

function unwrap(json: unknown): Record<string, unknown> {
  if (json !== null && typeof json === "object" && !Array.isArray(json)) {
    const obj = json as Record<string, unknown>;
    if (typeof obj.data === "object" && obj.data !== null && !Array.isArray(obj.data)) {
      return obj.data as Record<string, unknown>;
    }
    return obj;
  }
  return {};
}

// Mirrors the unwrapItems logic in useSessionInventory — handles all known
// response envelope shapes from the production and local-dev APIs.
function unwrapInventoryItems(json: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(json)) return json as Array<Record<string, unknown>>;
  if (json !== null && typeof json === "object") {
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as Array<Record<string, unknown>>;
    if (Array.isArray(obj.data)) return obj.data as Array<Record<string, unknown>>;
    if (obj.data !== null && typeof obj.data === "object" && !Array.isArray(obj.data)) {
      const inner = obj.data as Record<string, unknown>;
      if (Array.isArray(inner.items)) return inner.items as Array<Record<string, unknown>>;
    }
  }
  return [];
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
          activeSessions = sessionsJson as ActiveSessionRaw[];
        }
      }

      // Fetch full detail + inventory for each active session in parallel.
      // /sessions/active only returns basic fields.
      // /sessions/:id gives us locations with value + itemCount.
      // /sessions/:id/inventory gives per-item currentCount + locationId,
      //   which we use to compute countedItems per location client-side
      //   (the production API does not include countedItems in location objects).
      const [detailResults, inventoryResults] = await Promise.all([
        Promise.all(
          activeSessions.map((s) =>
            fetch(`${backendUrl}/api/mobile/sessions/${s.id}`, {
              headers: authHeader,
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          )
        ),
        Promise.all(
          activeSessions.map((s) =>
            fetch(`${backendUrl}/api/mobile/sessions/${s.id}/inventory`, {
              headers: authHeader,
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          )
        ),
      ]);

      const recentSessions: RecentSession[] = activeSessions.map((s, i) => {
        const detail = unwrap(detailResults[i]);

        // Build a map of locationId → number of counted items from inventory.
        // Uses unwrapInventoryItems to handle all known response envelope shapes,
        // and reads both camelCase and snake_case field names to match production
        // and local-dev API responses.
        const countedByLocation = new Map<string, number>();
        const inventoryItems = unwrapInventoryItems(inventoryResults[i]);
        for (const item of inventoryItems) {
          const locId = str(item.locationId ?? item.location_id);
          if (!locId) continue;
          const count = num(item.currentCount ?? item.current_count ?? item.count ?? item.quantity);
          if (count > 0) {
            countedByLocation.set(locId, (countedByLocation.get(locId) ?? 0) + 1);
          }
        }

        const locations = Array.isArray(detail.locations)
          ? normalizeLocations(detail.locations as unknown[], countedByLocation)
          : [];

        return {
          id: s.id,
          name: s.name,
          status: "active" as const,
          startedAt: s.startedAt,
          completedAt: s.completedAt ?? null,
          isPowerSession: s.isPowerSession ?? false,
          scanCount: s.scanCount ?? 0,
          totalItems: num(detail.totalItems ?? detail.total_items),
          totalValue: num(detail.totalValue ?? detail.total_value),
          locations,
        };
      });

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
