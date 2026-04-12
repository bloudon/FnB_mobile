import { useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

const DEBOUNCE_MS = 500;

export function useUpdateItemCount(sessionId: string) {
  const { getToken } = useAuth();
  const { backendUrl } = useScan();
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pending = useRef<Record<string, number>>({});

  const patch = useCallback(
    async (itemId: string, count: number): Promise<void> => {
      try {
        const token = await getToken();
        await fetch(
          `${backendUrl}/api/mobile/sessions/${sessionId}/inventory/${itemId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ count }),
          }
        );
      } catch {
        // silent — optimistic UI already applied locally
      }
    },
    [getToken, backendUrl, sessionId]
  );

  const saveCount = useCallback(
    (itemId: string, count: number) => {
      pending.current[itemId] = count;
      if (timers.current[itemId]) {
        clearTimeout(timers.current[itemId]);
      }
      timers.current[itemId] = setTimeout(() => {
        const c = pending.current[itemId];
        delete pending.current[itemId];
        delete timers.current[itemId];
        patch(itemId, c);
      }, DEBOUNCE_MS);
    },
    [patch]
  );

  const flushAll = useCallback(async (): Promise<void> => {
    Object.values(timers.current).forEach(clearTimeout);
    timers.current = {};
    const snapshot = { ...pending.current };
    pending.current = {};
    await Promise.all(
      Object.entries(snapshot).map(([itemId, count]) => patch(itemId, count))
    );
  }, [patch]);

  return { saveCount, flushAll };
}
