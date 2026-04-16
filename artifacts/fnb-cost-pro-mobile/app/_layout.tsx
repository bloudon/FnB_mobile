import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { Feather } from "@expo/vector-icons";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Redirect, Stack, router, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { Pressable } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ScanProvider } from "@/context/ScanContext";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

const HEADER_STYLE = {
  backgroundColor: "#1B4332",
} as const;

const HEADER_OPTIONS = {
  headerStyle: HEADER_STYLE,
  headerTintColor: "#FFFFFF",
  headerTitleStyle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 17,
    color: "#FFFFFF",
  } as const,
  headerBackTitle: "Back",
} as const;

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const segments = useSegments();

  const isOnLoginScreen = segments[0] === "login";

  if (isLoading) return null;

  if (!user && !isOnLoginScreen) {
    return <Redirect href="/login" />;
  }

  if (user && isOnLoginScreen) {
    return <Redirect href="/" />;
  }

  return <>{children}</>;
}

function RootLayoutNav() {
  return (
    <AuthGate>
      <Stack>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="camera"
          options={{ title: "Scan Inventory", ...HEADER_OPTIONS }}
        />
        <Stack.Screen
          name="results"
          options={{ title: "Scan Results", ...HEADER_OPTIONS }}
        />
        <Stack.Screen
          name="settings"
          options={{ title: "Settings", ...HEADER_OPTIONS }}
        />
        <Stack.Screen
          name="session/[id]"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="session/items"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="session/count/[id]"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="inventory-web"
          options={{
            title: "Inventory",
            ...HEADER_OPTIONS,
            headerLeft: () => (
              <Pressable
                onPress={() => router.replace("/(tabs)")}
                hitSlop={10}
                style={{ paddingHorizontal: 4, paddingVertical: 4 }}
              >
                <Feather name="home" size={22} color="#fff" />
              </Pressable>
            ),
          }}
        />
      </Stack>
    </AuthGate>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView>
            <KeyboardProvider>
              <AuthProvider>
                <ScanProvider>
                  <RootLayoutNav />
                </ScanProvider>
              </AuthProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
