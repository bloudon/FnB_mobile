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

const TOKEN_KEY = "@fnb_auth_token";
const USER_KEY = "@fnb_auth_user";

export interface AuthUser {
  email: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  getToken: () => Promise<string | null>;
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
    const response = await fetch("https://app.fnbcostpro.com/api/auth/login", {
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

    const session =
      typeof data.session === "object" && data.session !== null
        ? data.session as Record<string, unknown>
        : null;

    const authToken =
      typeof data.token === "string"
        ? data.token
        : typeof data.access_token === "string"
        ? data.access_token
        : typeof session?.access_token === "string"
        ? session.access_token
        : null;

    if (!authToken) {
      throw new Error("No auth token received from server.");
    }

    const authUser: AuthUser = {
      email: typeof data.email === "string" ? data.email : email,
    };

    await Promise.all([
      secureSet(TOKEN_KEY, authToken),
      secureSet(USER_KEY, JSON.stringify(authUser)),
    ]);

    setToken(authToken);
    setUser(authUser);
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

  // Keep the shared api-client-react fetch utility wired to the current token
  // and handle 401 responses centrally by triggering logout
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
    <AuthContext.Provider value={{ user, token, isLoading, login, logout, getToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
