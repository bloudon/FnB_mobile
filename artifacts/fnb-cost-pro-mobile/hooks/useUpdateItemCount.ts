import { useCallback, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

const DEBOUNCE_MS = 600;

export function useUpdateItemCount(sessionId: string) {
  const { getToken } = useAuth();
  const { backendUrl } = useScan();
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const saveCount = useCallback(
    (itemId: string, count: number) => {
      if (timers.current[itemId]) {
        clearTimeout(timers.current[itemId]);
      }
      timers.current[itemId] = setTimeout(async () => {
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
          // silent — optimistic UI already applied
        }
      }, DEBOUNCE_MS);
    },
    [getToken, backendUrl, sessionId]
  );

  const flushAll = useCallback(() => {
    Object.values(timers.current).forEach(clearTimeout);
    timers.current = {};
  }, []);

  return { saveCount, flushAll };
}
