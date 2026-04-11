import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useState } from "react";

const DEFAULT_URL = "https://app.fnbcostpro.com";
const URL_STORAGE_KEY = "fnb_backend_url";

export type ScanResult = {
  success: boolean;
  statusCode?: number;
  data?: unknown;
  error?: string;
} | null;

interface ScanContextValue {
  backendUrl: string;
  setBackendUrl: (url: string) => Promise<void>;
  lastResult: ScanResult;
  setLastResult: (result: ScanResult) => void;
  selectedSessionId: string | null;
  setSelectedSessionId: (id: string | null) => void;
}

const ScanContext = createContext<ScanContextValue | null>(null);

export function ScanProvider({ children }: { children: React.ReactNode }) {
  const [backendUrl, setBackendUrlState] = useState(DEFAULT_URL);
  const [lastResult, setLastResult] = useState<ScanResult>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(URL_STORAGE_KEY)
      .then((stored) => {
        if (stored) setBackendUrlState(stored);
      })
      .catch(() => {});
  }, []);

  const setBackendUrl = async (url: string) => {
    const normalized = url.trim().replace(/\/$/, "");
    await AsyncStorage.setItem(URL_STORAGE_KEY, normalized);
    setBackendUrlState(normalized);
  };

  return (
    <ScanContext.Provider
      value={{
        backendUrl,
        setBackendUrl,
        lastResult,
        setLastResult,
        selectedSessionId,
        setSelectedSessionId,
      }}
    >
      {children}
    </ScanContext.Provider>
  );
}

export function useScan() {
  const ctx = useContext(ScanContext);
  if (!ctx) throw new Error("useScan must be used within ScanProvider");
  return ctx;
}
