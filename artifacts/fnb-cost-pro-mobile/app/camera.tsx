import { Feather } from "@expo/vector-icons";
import { CameraType, CameraView, useCameraPermissions } from "expo-camera";
import { File } from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { fetch } from "expo/fetch";
import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useScan } from "@/context/ScanContext";
import { useColors } from "@/hooks/useColors";

export default function CameraScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { backendUrl, setLastResult } = useScan();
  const { getToken, logout } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing] = useState<CameraType>("back");
  const [isUploading, setIsUploading] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  const uploadImage = async (uri: string) => {
    setIsUploading(true);
    let navigateToResults = false;
    try {
      const file = new File(uri);
      const formData = new FormData();
      formData.append("image", file);

      const url = `${backendUrl}/verify-inventory`;

      const headers: Record<string, string> = {};
      const authToken = await getToken();
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: formData,
      });

      if (response.status === 401) {
        await logout();
        return;
      }

      let data: unknown;
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      setLastResult({
        success: response.ok,
        statusCode: response.status,
        data,
      });
      navigateToResults = true;
    } catch (error) {
      setLastResult({
        success: false,
        error:
          error instanceof Error ? error.message : "Upload failed. Check your connection.",
      });
      navigateToResults = true;
    } finally {
      setIsUploading(false);
      if (navigateToResults) {
        router.push("/results");
      }
    }
  };

  const handleCapture = async () => {
    if (!cameraRef.current || isUploading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const photo = await cameraRef.current.takePictureAsync({
      quality: 0.8,
      skipProcessing: false,
    });
    if (photo) await uploadImage(photo.uri);
  };

  const handleLibrary = async () => {
    if (isUploading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]) {
      await uploadImage(result.assets[0].uri);
    }
  };

  if (Platform.OS === "web") {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <View style={[styles.iconCircle, { backgroundColor: colors.muted }]}>
          <Feather name="camera-off" size={40} color={colors.mutedForeground} />
        </View>
        <Text style={[styles.permTitle, { color: colors.foreground }]}>
          Camera unavailable on web
        </Text>
        <Text style={[styles.permSubtitle, { color: colors.mutedForeground }]}>
          Use the photo library to upload an inventory image
        </Text>
        <Pressable
          style={({ pressed }) => [
            styles.actionBtn,
            { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
          ]}
          onPress={handleLibrary}
        >
          <Feather name="image" size={18} color={colors.primaryForeground} />
          <Text style={[styles.actionBtnText, { color: colors.primaryForeground }]}>
            Choose from Library
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!permission) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <View style={[styles.iconCircle, { backgroundColor: colors.secondary }]}>
          <Feather name="camera" size={40} color={colors.primary} />
        </View>
        <Text style={[styles.permTitle, { color: colors.foreground }]}>
          Camera Access Required
        </Text>
        <Text style={[styles.permSubtitle, { color: colors.mutedForeground }]}>
          Allow camera access to scan inventory items with your device camera.
        </Text>
        {permission.canAskAgain ? (
          <Pressable
            style={({ pressed }) => [
              styles.actionBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
            ]}
            onPress={requestPermission}
          >
            <Feather name="camera" size={18} color={colors.primaryForeground} />
            <Text style={[styles.actionBtnText, { color: colors.primaryForeground }]}>
              Allow Camera Access
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.deniedBox, { backgroundColor: colors.muted }]}>
            <Text style={[styles.deniedText, { color: colors.mutedForeground }]}>
              Camera permission was denied. Enable it in your device Settings to continue.
            </Text>
          </View>
        )}
        <Pressable style={styles.libraryLink} onPress={handleLibrary}>
          <Text style={[styles.libraryLinkText, { color: colors.primary }]}>
            Choose from Library instead
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={styles.camera} facing={facing}>
        <View style={styles.overlay}>
          <View style={styles.scanFrame}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>
          <Text style={styles.scanHint}>
            Position inventory within the frame
          </Text>
        </View>

        {isUploading && (
          <View style={styles.uploadingOverlay}>
            <View style={styles.uploadingCard}>
              <ActivityIndicator size="large" color="#1B4332" />
              <Text style={styles.uploadingTitle}>Analyzing inventory...</Text>
              <Text style={styles.uploadingSubtitle}>
                GPT-4o is processing your image
              </Text>
            </View>
          </View>
        )}

        <View
          style={[
            styles.controls,
            { paddingBottom: insets.bottom + 24 },
          ]}
        >
          <Pressable
            style={({ pressed }) => [
              styles.sideBtn,
              { opacity: pressed || isUploading ? 0.6 : 1 },
            ]}
            onPress={handleLibrary}
            disabled={isUploading}
            testID="library-button"
          >
            <Feather name="image" size={22} color="white" />
            <Text style={styles.sideBtnLabel}>Library</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.captureBtn,
              { opacity: pressed || isUploading ? 0.7 : 1 },
            ]}
            onPress={handleCapture}
            disabled={isUploading}
            testID="capture-button"
          >
            <View style={styles.captureBtnInner} />
          </Pressable>

          <View style={styles.sidePlaceholder} />
        </View>
      </CameraView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  camera: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 36,
    gap: 16,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  permTitle: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    fontFamily: "Inter_700Bold",
  },
  permSubtitle: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
    fontFamily: "Inter_400Regular",
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 4,
  },
  actionBtnText: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  deniedBox: {
    borderRadius: 10,
    padding: 16,
    marginTop: 4,
  },
  deniedText: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    fontFamily: "Inter_400Regular",
  },
  libraryLink: {
    padding: 10,
  },
  libraryLinkText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  scanFrame: {
    width: 270,
    height: 270,
    position: "relative",
  },
  corner: {
    position: "absolute",
    width: 28,
    height: 28,
    borderColor: "white",
    borderRadius: 3,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
  },
  scanHint: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingHorizontal: 20,
  },
  uploadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  uploadingCard: {
    backgroundColor: "white",
    borderRadius: 20,
    padding: 36,
    alignItems: "center",
    gap: 12,
    width: 240,
  },
  uploadingTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111827",
    fontFamily: "Inter_700Bold",
  },
  uploadingSubtitle: {
    fontSize: 13,
    color: "#6B7280",
    textAlign: "center",
    fontFamily: "Inter_400Regular",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 48,
    paddingTop: 28,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  captureBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3,
    borderColor: "white",
    alignItems: "center",
    justifyContent: "center",
  },
  captureBtnInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "white",
  },
  sideBtn: {
    alignItems: "center",
    gap: 4,
    width: 52,
  },
  sideBtnLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  sidePlaceholder: {
    width: 52,
  },
});
