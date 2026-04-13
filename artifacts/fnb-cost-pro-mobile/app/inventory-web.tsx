import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import WebView, { WebViewNavigation } from "react-native-webview";
import { useAuth } from "@/context/AuthContext";

const INVENTORY_URL = "https://app.fnbcostpro.com/inventory-sessions?embedded=true";

export default function InventoryWebScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const webViewRef = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const canGoBackRef = useRef(false);

  const handleNavigationStateChange = useCallback((navState: WebViewNavigation) => {
    canGoBackRef.current = navState.canGoBack;
  }, []);

  const handleBackPress = useCallback(() => {
    if (canGoBackRef.current && webViewRef.current) {
      webViewRef.current.goBack();
      return true;
    }
    if (router.canGoBack()) {
      router.back();
      return true;
    }
    return false;
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;
      const sub = BackHandler.addEventListener("hardwareBackPress", handleBackPress);
      return () => sub.remove();
    }, [handleBackPress])
  );

  const handleLoadStart = useCallback(() => {
    setLoading(true);
    if (token && webViewRef.current) {
      const safeToken = token.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/;/g, "%3B");
      webViewRef.current.injectJavaScript(
        `document.cookie = "session=${safeToken}; path=/;"; true;`
      );
    }
  }, [token]);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  return (
    <View style={[styles.root, { paddingBottom: bottomPad }]}>
      <WebView
        ref={webViewRef}
        source={{ uri: INVENTORY_URL }}
        onLoadStart={handleLoadStart}
        onLoadEnd={() => setLoading(false)}
        onNavigationStateChange={handleNavigationStateChange}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsBackForwardNavigationGestures
      />
      {loading && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#1B4332" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#fff",
  },
  webview: {
    flex: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
});
