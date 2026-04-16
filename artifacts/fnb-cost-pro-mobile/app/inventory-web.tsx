import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import WebView, { WebViewNavigation } from "react-native-webview";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";

const INVENTORY_URL = "https://app.fnbcostpro.com/inventory-sessions?embedded=true";

const INJECTED_SCRIPT = `(function(){
  var tok=new URLSearchParams(window.location.search).get('mobileToken');
  if(!tok)return;
  var oF=window.fetch;
  window.fetch=function(i,o){o=o||{};o.headers=Object.assign({'Authorization':'Bearer '+tok},o.headers||{});return oF.call(this,i,o);};
  var oO=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(){this._mt=tok;return oO.apply(this,arguments);};
  var oS=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send=function(){if(this._mt){try{this.setRequestHeader('Authorization','Bearer '+this._mt);}catch(e){}}return oS.apply(this,arguments);};
})();true;`;

export default function InventoryWebScreen() {
  const insets = useSafeAreaInsets();
  const { getToken } = useAuth();
  const navigation = useNavigation();
  const { targetPath } = useLocalSearchParams<{ targetPath?: string }>();
  const {
    backendUrl,
    selectedSessionId,
    setSelectedSessionId,
    setSelectedItemId,
    setSelectedItemName,
    setScanCategoryId,
    setScanLocationId,
  } = useScan();

  const webViewRef = useRef<WebView>(null);
  const canGoBackRef = useRef(false);

  const [mobileToken, setMobileToken] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(true);
  const [tokenError, setTokenError] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState(false);
  const initialLoadDone = useRef(false);

  const loadToken = useCallback(async () => {
    setTokenLoading(true);
    setTokenError(false);
    setMobileToken(null);
    setPageError(false);
    setPageLoading(true);
    initialLoadDone.current = false;
    try {
      const tok = await getToken();
      if (!tok) { setTokenError(true); return; }
      setMobileToken(tok);
    } catch {
      setTokenError(true);
    } finally {
      setTokenLoading(false);
    }
  }, [getToken]);

  useFocusEffect(
    useCallback(() => { loadToken(); }, [loadToken])
  );

  const handleBackPress = useCallback(() => {
    if (canGoBackRef.current && webViewRef.current) {
      webViewRef.current.goBack();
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

  const handleNavigationStateChange = useCallback((navState: WebViewNavigation) => {
    canGoBackRef.current = navState.canGoBack;
  }, []);

  const handleWebViewRetry = useCallback(() => { loadToken(); }, [loadToken]);

  const scanningRef = useRef(false);

  const handleScan = useCallback(() => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    if (!selectedSessionId) {
      getToken().then((token) => {
        if (!token) return;
        return fetch(`${backendUrl}/api/mobile/sessions/active`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }).then((res) => {
        if (res && res.ok) return res.json();
      }).then((data) => {
        const id = Array.isArray(data) ? data[0]?.id : data?.id;
        if (id) setSelectedSessionId(id);
      }).catch(() => {});
    }

    setSelectedItemId(null);
    setSelectedItemName(null);
    setScanCategoryId(null);
    setScanLocationId(null);
    scanningRef.current = false;
    router.push("/camera");
  }, [
    selectedSessionId,
    backendUrl,
    getToken,
    setSelectedSessionId,
    setSelectedItemId,
    setSelectedItemName,
    setScanCategoryId,
    setScanLocationId,
  ]);

  const handleScanRef = useRef(handleScan);
  handleScanRef.current = handleScan;

  useEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <Pressable
          onPress={() => router.replace("/(tabs)")}
          hitSlop={10}
          style={styles.headerHomeBtn}
        >
          <Feather name="home" size={22} color="#fff" />
        </Pressable>
      ),
      headerRight: () => (
        <Pressable
          onPress={() => handleScanRef.current()}
          hitSlop={10}
          testID="inventory-scan-btn-header"
          style={styles.headerCameraBtn}
        >
          <Text style={styles.headerCameraText}>Scan</Text>
        </Pressable>
      ),
    });
  }, [navigation]);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  if (tokenLoading) {
    return (
      <View style={[styles.centered, { paddingBottom: bottomPad }]}>
        <ActivityIndicator size="large" color="#1B4332" />
        <Text style={styles.loadingText}>Opening inventory…</Text>
      </View>
    );
  }

  if (tokenError) {
    return (
      <View style={[styles.centered, { paddingBottom: bottomPad }]}>
        <View style={styles.errorCard}>
          <Feather name="wifi-off" size={36} color="#DC2626" />
          <Text style={styles.errorTitle}>Could not connect</Text>
          <Text style={styles.errorDesc}>
            Your session could not be loaded. Please try again.
          </Text>
          <Pressable
            style={({ pressed }) => [styles.retryBtn, { opacity: pressed ? 0.75 : 1 }]}
            onPress={loadToken}
            testID="token-retry-btn"
          >
            <Feather name="refresh-cw" size={16} color="#fff" />
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const baseWebUrl = targetPath
    ? `https://app.fnbcostpro.com/${targetPath}?embedded=true`
    : INVENTORY_URL;
  const webViewUri = mobileToken
    ? `${baseWebUrl}&mobileToken=${encodeURIComponent(mobileToken)}`
    : null;

  return (
    <View style={[styles.root, { paddingBottom: bottomPad }]}>
      {webViewUri && (
        <WebView
          ref={webViewRef}
          source={{ uri: webViewUri }}
          injectedJavaScriptBeforeContentLoaded={INJECTED_SCRIPT}
          onLoadStart={() => {
            if (!initialLoadDone.current) { setPageLoading(true); setPageError(false); }
          }}
          onLoadEnd={() => {
            if (!initialLoadDone.current) { initialLoadDone.current = true; setPageLoading(false); }
          }}
          onError={() => {
            if (!initialLoadDone.current) {
              initialLoadDone.current = true;
              setPageLoading(false);
              setPageError(true);
            }
          }}
          onHttpError={(e) => {
            if (!initialLoadDone.current && e.nativeEvent.statusCode >= 400) {
              initialLoadDone.current = true;
              setPageLoading(false);
              setPageError(true);
            }
          }}
          onNavigationStateChange={handleNavigationStateChange}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          allowsBackForwardNavigationGestures
        />
      )}

      {pageLoading && !pageError && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#1B4332" />
        </View>
      )}

      {pageError && (
        <View style={styles.errorOverlay}>
          <View style={styles.errorCard}>
            <Feather name="alert-circle" size={36} color="#DC2626" />
            <Text style={styles.errorTitle}>Page failed to load</Text>
            <Text style={styles.errorDesc}>
              The inventory page could not be loaded. Tap to try again.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.retryBtn, { opacity: pressed ? 0.75 : 1 }]}
              onPress={handleWebViewRetry}
              testID="webview-retry-btn"
            >
              <Feather name="refresh-cw" size={16} color="#fff" />
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        </View>
      )}

      {!tokenLoading && !tokenError && (
        <Pressable
          style={({ pressed }) => [
            styles.fab,
            { bottom: bottomPad + 24 },
            pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] },
          ]}
          onPress={handleScan}
          testID="inventory-scan-btn-fab"
        >
          <Text style={styles.fabIcon}>📷</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#fff",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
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
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#6B7280",
    textAlign: "center",
  },
  errorCard: {
    alignItems: "center",
    gap: 12,
    maxWidth: 320,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: "#111827",
    textAlign: "center",
  },
  errorDesc: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 21,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#1B4332",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    marginTop: 4,
  },
  retryBtnText: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },
  headerHomeBtn: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  headerCameraBtn: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  headerCameraText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#D97706",
  },
  fab: {
    position: "absolute",
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#D97706",
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  fabIcon: {
    fontSize: 24,
    lineHeight: 30,
  },
});
