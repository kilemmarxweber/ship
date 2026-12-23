import { Ionicons } from "@expo/vector-icons";
import { useState, type ComponentProps } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import { usePrefs } from "@/src/prefs";
import { darkColors, lightColors } from "@/src/theme";
import { useColors } from "@/src/use-colors";

type SearchFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  autoFocus?: boolean;
  returnKeyType?: TextInputProps["returnKeyType"];
  clearable?: boolean;
  icon?: ComponentProps<typeof Ionicons>["name"];
  /** Force un rendu clair/sombre (sinon : thème utilisateur). */
  tone?: "light" | "dark";
} & Pick<
  TextInputProps,
  "onSubmitEditing" | "keyboardType" | "autoCapitalize" | "autoCorrect"
>;

/** Same soft fill + hover/focus feel as the comments composer (`#1C1C1E` / `#F2F2F7`). */
export function SearchField({
  value,
  onChangeText,
  placeholder = "Rechercher…",
  style,
  autoFocus,
  returnKeyType = "search",
  clearable = true,
  icon = "search",
  tone,
  onSubmitEditing,
  keyboardType,
  autoCapitalize = "none",
  autoCorrect = false,
}: SearchFieldProps) {
  const c = useColors();
  const theme = usePrefs((state) => state.theme);
  const dark = tone ? tone === "dark" : theme === "dark";
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const active = focused || hovered;

  const palette = dark ? darkColors : lightColors;
  const fill = active ? (dark ? "#2C2C2E" : "#F7F7FA") : palette.fieldBg;
  const placeholderColor = dark ? "rgba(255,255,255,0.35)" : "#6E6E78";
  const iconColor = dark ? "rgba(255,255,255,0.45)" : "#6E6E78";

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: fill,
          borderColor: focused ? palette.emerald : palette.fieldBorder,
        },
        style,
      ]}
      {...(Platform.OS === "web"
        ? {
            onMouseEnter: () => setHovered(true),
            onMouseLeave: () => setHovered(false),
          }
        : null)}
    >
      <Ionicons name={icon} size={18} color={iconColor} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={placeholderColor}
        autoFocus={autoFocus}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        clearButtonMode={clearable ? "while-editing" : "never"}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          styles.input,
          {
            color: dark ? "#fff" : tone === "light" ? "#0F0F16" : c.text,
            ...(Platform.OS === "web"
              ? ({ outlineStyle: "none", outlineWidth: 0 } as object)
              : null),
          },
        ]}
      />
      {clearable && value && Platform.OS !== "ios" ? (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Effacer"
        >
          <Ionicons name="close-circle" size={18} color={iconColor} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 17,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
    minHeight: 28,
    ...(Platform.OS === "web"
      ? ({ outlineStyle: "none", outlineWidth: 0 } as object)
      : null),
  },
});
