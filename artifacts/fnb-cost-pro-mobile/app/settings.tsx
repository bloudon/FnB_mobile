import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useScan } from "@/context/ScanContext";
import { useColors } from "@/hooks/useColors";

const DEFAULT_URL = "https://app.fnbcostpro.com";

export default function SettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { backendUrl, setBackendUrl } = useScan();
  const [inputValue, setInputValue] = useState(backendUrl);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    setInputValue(backendUrl);
  }, [backendUrl]);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const handleSave = async () => {
    const trimmed = inputValue.trim();
    if (!trimmed) {
      Alert.alert("Invalid URL", "Please enter a valid backend URL.");
      return;
    }
    try {
      await setBackendUrl(trimmed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2000);
    } catch {
      Alert.alert("Error", "Failed to save settings. Please try again.");
    }
  };

  const handleReset = () => {
    Alert.alert(
      "Reset to Default",
      `Reset backend URL to:\n${DEFAULT_URL}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          onPress: async () => {
            await setBackendUrl(DEFAULT_URL);
            setInputValue(DEFAULT_URL);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          },
        },
      ]
    );
  };

  const isDirty = inputValue.trim() !== backendUrl;

  return (
    <KeyboardAwareScrollView
      style={[styles.root, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: bottomPad + 24 },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
          Backend Configuration
        </Text>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.fieldHeader}>
            <Feather name="server" size={16} color={colors.primary} />
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
              Backend URL
            </Text>
          </View>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.muted,
                borderColor: isDirty ? colors.primary : colors.border,
                color: colors.foreground,
              },
            ]}
            value={inputValue}
            onChangeText={(text) => {
              setInputValue(text);
              setIsSaved(false);
            }}
            placeholder="https://app.fnbcostpro.com"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
            onSubmitEditing={handleSave}
            testID="backend-url-input"
          />
          <Text style={[styles.fieldDesc, { color: colors.mutedForeground }]}>
            The base URL for the FNB Cost Pro backend. Images are sent to{" "}
            <Text style={{ color: colors.primary }}>
              {inputValue.trim() || DEFAULT_URL}/verify-inventory
            </Text>
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          style={({ pressed }) => [
            styles.saveBtn,
            {
              backgroundColor: isSaved
                ? colors.success
                : isDirty
                ? colors.primary
                : colors.muted,
              opacity: pressed ? 0.88 : 1,
            },
          ]}
          onPress={handleSave}
          disabled={!isDirty && !isSaved}
          testID="save-settings-button"
        >
          <Feather
            name={isSaved ? "check" : "save"}
            size={18}
            color={isDirty || isSaved ? colors.primaryForeground : colors.mutedForeground}
          />
          <Text
            style={[
              styles.saveBtnText,
              {
                color:
                  isDirty || isSaved
                    ? colors.primaryForeground
                    : colors.mutedForeground,
              },
            ]}
          >
            {isSaved ? "Saved" : "Save Changes"}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.resetBtn,
            {
              borderColor: colors.border,
              backgroundColor: colors.background,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
          onPress={handleReset}
        >
          <Feather name="rotate-ccw" size={16} color={colors.mutedForeground} />
          <Text style={[styles.resetBtnText, { color: colors.mutedForeground }]}>
            Reset to Default
          </Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
          About
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {[
            { label: "App", value: "FNB Cost Pro Mobile" },
            { label: "Endpoint", value: "/verify-inventory" },
            { label: "Method", value: "POST (multipart/form-data)" },
            { label: "AI Model", value: "GPT-4o" },
          ].map(({ label, value }, i, arr) => (
            <View
              key={label}
              style={[
                styles.infoRow,
                i < arr.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>
                {label}
              </Text>
              <Text style={[styles.infoValue, { color: colors.foreground }]}>
                {value}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 24,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    fontFamily: "Inter_600SemiBold",
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  fieldHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  fieldLabel: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  input: {
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  fieldDesc: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: "Inter_400Regular",
  },
  actions: {
    gap: 10,
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
    borderRadius: 12,
  },
  saveBtnText: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  resetBtnText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    gap: 12,
  },
  infoLabel: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  infoValue: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "right",
    flex: 1,
  },
});
