import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Platform } from "react-native";
import { setAuthTokenGetter, setUnauthorizedHandler } from "@workspace/api-client-react";

const TOKEN_KEY = "fnb_auth_token";
const USER_KEY = "fnb_auth_user";

export interface AuthUser {
  email: string;
  name?: string;
  userId?: string;
  companyId?: string;
  role?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  getToken: () => Promise<string | null>;
  updateName: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function secureSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function secureDelete(key: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

function decodeJwtName(token: string): string | undefined {
  try {
    const payloadB64 = token.split(".")[1];
    if (!payloadB64) return undefined;
    const padded = payloadB64 + "==".slice((payloadB64.length % 4) || 4);
    const json = JSON.parse(atob(padded)) as Record<string, unknown>;
    const candidate =
      (typeof json.name === "string" && json.name) ||
      (typeof json.given_name === "string" && json.given_name) ||
      (typeof json.display_name === "string" && json.display_name) ||
      (typeof json.displayName === "string" && json.displayName);
    return candidate || undefined;
  } catch {
    return undefined;
  }
}

function extractName(data: Record<string, unknown>, token: string): string | undefined {
  const user = data.user as Record<string, unknown> | undefined;
  return (
    (typeof data.name === "string" && data.name) ||
    (typeof data.displayName === "string" && data.displayName) ||
    (typeof data.display_name === "string" && data.display_name) ||
    (typeof data.first_name === "string" && data.first_name) ||
    (typeof data.firstName === "string" && data.firstName) ||
    (typeof user?.name === "string" && user.name) ||
    (typeof user?.displayName === "string" && (user.displayName as string)) ||
    decodeJwtName(token) ||
    undefined
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function hydrate() {
      try {
        const [storedToken, storedUser] = await Promise.all([
          secureGet(TOKEN_KEY),
          secureGet(USER_KEY),
        ]);
        if (storedToken && storedUser) {
          setToken(storedToken);
          setUser(JSON.parse(storedUser) as AuthUser);
        }
      } catch {
        // If hydration fails we stay logged out
      } finally {
        setIsLoading(false);
      }
    }
    hydrate();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const response = await fetch("https://app.fnbcostpro.com/api/mobile/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      let message = "Invalid email or password.";
      try {
        const data = await response.json() as Record<string, unknown>;
        if (typeof data.message === "string" && data.message) {
          message = data.message;
        } else if (typeof data.error === "string" && data.error) {
          message = data.error;
        }
      } catch {
        // ignore parse errors
      }
      throw new Error(message);
    }

    const data = await response.json() as Record<string, unknown>;

    const authToken =
      typeof data.token === "string"
        ? data.token
        : typeof data.access_token === "string"
        ? data.access_token
        : null;

    if (!authToken) {
      throw new Error("No auth token received from server.");
    }

    const nested = data.user as Record<string, unknown> | undefined;

    const authUser: AuthUser = {
      email:
        (typeof data.email === "string" && data.email) ||
        (typeof nested?.email === "string" && nested.email) ||
        email,
      name: extractName(data, authToken),
      userId:
        (typeof data.userId === "string" ? data.userId : undefined) ??
        (typeof data.id === "string" ? data.id : undefined) ??
        (typeof nested?.id === "string" ? nested.id : undefined) ??
        (typeof nested?.userId === "string" ? nested.userId : undefined),
      companyId:
        (typeof data.companyId === "string" ? data.companyId : undefined) ??
        (typeof nested?.companyId === "string" ? nested.companyId : undefined),
      role:
        (typeof data.role === "string" ? data.role : undefined) ??
        (typeof nested?.role === "string" ? nested.role : undefined),
    };

    await Promise.all([
      secureSet(TOKEN_KEY, authToken),
      secureSet(USER_KEY, JSON.stringify(authUser)),
    ]);

    setToken(authToken);
    setUser(authUser);
  }, []);

  const updateName = useCallback(async (name: string) => {
    setUser((prev) => {
      if (!prev) return prev;
      if (prev.name === name) return prev;
      const updated = { ...prev, name };
      secureSet(USER_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  }, []);

  const logout = useCallback(async () => {
    await Promise.all([secureDelete(TOKEN_KEY), secureDelete(USER_KEY)]);
    setToken(null);
    setUser(null);
    router.replace("/login");
  }, []);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (token) return token;
    return secureGet(TOKEN_KEY);
  }, [token]);

  useEffect(() => {
    setAuthTokenGetter(() => secureGet(TOKEN_KEY));
    return () => {
      setAuthTokenGetter(null);
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(async () => {
      await Promise.all([secureDelete(TOKEN_KEY), secureDelete(USER_KEY)]);
      setToken(null);
      setUser(null);
      router.replace("/login");
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout, getToken, updateName }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
