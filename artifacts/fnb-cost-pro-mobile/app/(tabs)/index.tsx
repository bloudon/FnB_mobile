import { Feather } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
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
import WebView, { WebViewMessageEvent, WebViewNavigation } from "react-native-webview";
import { useAuth } from "@/context/AuthContext";

const DASHBOARD_URL = "https://app.fnbcostpro.com/dashboard/mobile?embedded=true";

// Injected BEFORE page JS:
//  1. Reads ?mobileToken= from URL and patches fetch + XHR to send it as a Bearer header.
//  2. Forwards window.console.{log,warn,error} and unhandled errors back to RN
//     via window.ReactNativeWebView.postMessage so we can see them in the Expo log.
//  3. Logs every fetch URL + status so we can spot 401/404/redirects from the page.
const INJECTED_SCRIPT = `(function(){
  function send(kind, payload){
    try { window.ReactNativeWebView.postMessage(JSON.stringify({kind: kind, payload: payload})); } catch(e){}
  }
  function safe(args){
    try { return Array.from(args).map(function(a){
      if (a instanceof Error) return a.stack || a.message;
      if (typeof a === 'object') { try { return JSON.stringify(a); } catch(_) { return String(a); } }
      return String(a);
    }).join(' '); } catch(_) { return '[unserializable]'; }
  }
  ['log','warn','error','info'].forEach(function(lvl){
    var orig = console[lvl];
    console[lvl] = function(){ send('console.'+lvl, safe(arguments)); try { orig.apply(console, arguments); } catch(_){} };
  });
  window.addEventListener('error', function(e){ send('window.error', (e && e.message) ? e.message : 'unknown'); });
  window.addEventListener('unhandledrejection', function(e){ send('promise.rejection', (e && e.reason) ? String(e.reason) : 'unknown'); });

  send('init', { url: window.location.href });

  // Token survives in-page navigation: the URL only carries it on the first
  // load, so persist it in sessionStorage for subsequent pages (Quick Access
  // tiles etc.) — otherwise those pages load unauthenticated and show 404s.
  var tok = new URLSearchParams(window.location.search).get('mobileToken');
  try {
    if (tok) { sessionStorage.setItem('fnbMobileToken', tok); }
    else { tok = sessionStorage.getItem('fnbMobileToken'); }
  } catch(e) {}
  send('token', { present: !!tok, length: tok ? tok.length : 0 });

  if (tok) {
    var oF = window.fetch;
    window.fetch = function(input, init){
      init = init || {};
      init.headers = Object.assign({'Authorization': 'Bearer ' + tok}, init.headers || {});
      var url = (typeof input === 'string') ? input : (input && input.url) || '';
      return oF.call(this, input, init).then(function(res){
        send('fetch', { url: url, status: res.status });
        return res;
      }).catch(function(err){
        send('fetch.error', { url: url, error: String(err) });
        throw err;
      });
    };
    var oO = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url){
      this._mt = tok; this._mUrl = url;
      return oO.apply(this, arguments);
    };
    var oS = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function(){
      var self = this;
      if (self._mt) { try { self.setRequestHeader('Authorization', 'Bearer ' + self._mt); } catch(_){} }
      self.addEventListener('loadend', function(){
        send('xhr', { url: self._mUrl, status: self.status });
      });
      return oS.apply(this, arguments);
    };
  }
})(); true;`;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { getToken } = useAuth();

  const webViewRef = useRef<WebView>(null);
  const canGoBackRef = useRef(false);

  const [mobileToken, setMobileToken] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(true);
  const [tokenError, setTokenError] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState(false);
  const [authRedirected, setAuthRedirected] = useState(false);
  const initialLoadDone = useRef(false);

  const loadToken = useCallback(async () => {
    setTokenLoading(true);
    setTokenError(false);
    setMobileToken(null);
    setPageError(false);
    setPageLoading(true);
    setAuthRedirected(false);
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
    }
    return true;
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
    console.log("[WebView nav]", navState.url, "loading=", navState.loading);
    if (navState.url && navState.url.includes("fnbcostpro.com/login")) {
      console.warn("[WebView] redirected to /login — auth guard rejected mobileToken");
      webViewRef.current?.stopLoading();
      setPageLoading(false);
      setAuthRedirected(true);
    }
  }, []);

  const handleWebViewMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const { kind, payload } = JSON.parse(event.nativeEvent.data) as {
        kind: string;
        payload: unknown;
      };
      const payloadStr =
        typeof payload === "string" ? payload : JSON.stringify(payload);
      // eslint-disable-next-line no-console
      console.log(`[WebView ${kind}]`, payloadStr);
    } catch {
      // eslint-disable-next-line no-console
      console.log("[WebView raw]", event.nativeEvent.data);
    }
  }, []);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const webViewUri = mobileToken
    ? `${DASHBOARD_URL}&mobileToken=${encodeURIComponent(mobileToken)}`
    : null;

  if (tokenLoading) {
    return (
      <View style={[styles.centered, { paddingBottom: bottomPad }]}>
        <ActivityIndicator size="large" color="#1B4332" />
        <Text style={styles.loadingText}>Opening dashboard…</Text>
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

  if (authRedirected) {
    return (
      <View style={[styles.centered, { paddingBottom: bottomPad }]}>
        <View style={styles.errorCard}>
          <Feather name="lock" size={36} color="#D97706" />
          <Text style={styles.errorTitle}>Authentication failed</Text>
          <Text style={styles.errorDesc}>
            Could not connect to the dashboard. Tap Retry to try again.
          </Text>
          <Pressable
            style={({ pressed }) => [styles.retryBtn, { opacity: pressed ? 0.75 : 1 }]}
            onPress={loadToken}
            testID="auth-retry-btn"
          >
            <Feather name="refresh-cw" size={16} color="#fff" />
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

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
          onMessage={handleWebViewMessage}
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

      {!pageError && (
        <Pressable
          style={({ pressed }) => [
            styles.settingsBtn,
            { top: insets.top + 10, opacity: pressed ? 0.7 : 1 },
          ]}
          onPress={() => router.push("/settings")}
          testID="settings-button"
          accessibilityLabel="Open settings"
          hitSlop={8}
        >
          <Feather name="settings" size={20} color="#1B4332" />
        </Pressable>
      )}

      {!pageLoading && !pageError && (
        <Pressable
          style={({ pressed }) => [styles.voiceFab, { opacity: pressed ? 0.85 : 1 }]}
          onPress={() => router.push("/voice-waste")}
          testID="voice-waste-fab"
          accessibilityLabel="Record a voice waste report"
        >
          <Feather name="mic" size={20} color="#fff" />
          <Text style={styles.voiceFabLabel}>Waste</Text>
        </Pressable>
      )}

      {pageError && (
        <View style={styles.errorOverlay}>
          <View style={styles.errorCard}>
            <Feather name="alert-circle" size={36} color="#DC2626" />
            <Text style={styles.errorTitle}>Page failed to load</Text>
            <Text style={styles.errorDesc}>
              The dashboard could not be loaded. Tap to try again.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.retryBtn, { opacity: pressed ? 0.75 : 1 }]}
              onPress={loadToken}
              testID="webview-retry-btn"
            >
              <Feather name="refresh-cw" size={16} color="#fff" />
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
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
  settingsBtn: {
    position: "absolute",
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
    zIndex: 10,
  },
  voiceFab: {
    position: "absolute",
    right: 20,
    bottom: 28,
    flexDirection: "row",
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 20,
    gap: 8,
    backgroundColor: "#1B4332",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  voiceFabLabel: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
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
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    color: "#111827",
    textAlign: "center",
  },
  errorDesc: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 20,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#1B4332",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  retryBtnText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: "#fff",
  },
});
