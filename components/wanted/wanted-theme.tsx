import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Platform, StyleSheet, View } from "react-native";

import { mediaUrl } from "@/src/api";
import { usePrefs } from "@/src/prefs";

/** Tokens maquette « Je cherche » : sombre (maquette) et clair. */
type Tokens = {
  bg: string;
  card: string;
  cardSoft: string;
  orange: string;
  text: string;
  muted: string;
  border: string;
  activeBg: string;
  activeFg: string;
  hero: readonly [string, string, string];
  skeleton: string;
  skeletonLine: string;
  contactBorder: string;
};

const TOKENS: Record<"dark" | "light", Tokens> = {
  dark: {
    bg: "#05080D",
    card: "#151A22",
    cardSoft: "#1A2230",
    orange: "#FF5A1F",
    text: "#F5F7FA",
    muted: "#9AA3B5",
    border: "rgba(255,255,255,0.06)",
    activeBg: "rgba(0,214,165,0.16)",
    activeFg: "#00D6A5",
    hero: ["#FF7A3D", "#FF5A1F", "#9A3412"],
    skeleton: "#171D27",
    skeletonLine: "#202733",
    contactBorder: "rgba(255,255,255,0.28)",
  },
  light: {
    bg: "#F3F3F7",
    card: "#FFFFFF",
    cardSoft: "#ECECF2",
    orange: "#FF5A1F",
    text: "#0F0F16",
    muted: "#5B6475",
    border: "rgba(0,0,0,0.08)",
    activeBg: "rgba(0,168,120,0.14)",
    activeFg: "#007A55",
    hero: ["#FF7A3D", "#FF5A1F", "#9A3412"],
    skeleton: "#E4E4EA",
    skeletonLine: "#D6D6DE",
    contactBorder: "rgba(0,0,0,0.14)",
  },
};

export function conditionLabel(condition?: string | null) {
  if (condition === "NEW_SHOP") return "Neuf";
  return "Occasion";
}

export function Cover({
  uri,
  size = 64,
  icon = "image-outline",
  radius = 16,
}: {
  uri?: string | null;
  size?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  radius?: number;
}) {
  const { T } = useWantedTheme();
  if (!uri) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: T.cardSoft,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name={icon} size={Math.round(size * 0.4)} color={T.muted} />
      </View>
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: "hidden",
        backgroundColor: "#F3F4F6",
      }}
    >
      <Image
        source={{ uri: mediaUrl(uri) ?? uri }}
        style={{ width: size, height: size }}
        contentFit="cover"
        contentPosition="center"
        recyclingKey={uri}
        transition={120}
      />
    </View>
  );
}

const makeStyles = (T: Tokens) =>
  StyleSheet.create({
  pane: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingWrap: { flex: 1, paddingHorizontal: 16, gap: 12 },
  skeleton: { backgroundColor: T.skeleton, overflow: "hidden" },
  skeletonHero: { height: 220, borderRadius: 26 },
  skeletonTitle: {
    width: 130,
    height: 18,
    borderRadius: 9,
    backgroundColor: T.skeletonLine,
    marginTop: 6,
  },
  skeletonCard: { height: 92, borderRadius: 22 },
  loadingSpinner: { position: "absolute", alignSelf: "center", top: "32%" },
  emptyTitle: { color: T.text, fontSize: 17, fontWeight: "700" },
  retry: {
    backgroundColor: T.orange,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: "#fff", fontWeight: "700" },
  headerBlock: { gap: 14, marginBottom: 4 },
  hero: {
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    ...Platform.select({
      ios: {
        shadowColor: "#FF5A1F",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.28,
        shadowRadius: 18,
      },
      android: { elevation: 6 },
      default: {},
    }),
  },
  heroIcon: {
    marginBottom: 12,
    textShadowColor: "rgba(255,255,255,0.35)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "800",
    lineHeight: 28,
    textAlign: "center",
    letterSpacing: 0.1,
    marginBottom: 8,
  },
  heroSub: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "500",
    textAlign: "center",
    marginBottom: 16,
  },
  heroCta: {
    alignSelf: "stretch",
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  heroCtaText: {
    flexShrink: 1,
    color: "#111722",
    fontWeight: "800",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    includeFontPadding: false,
  },
  sectionCount: { color: T.orange, fontWeight: "800" },
  howRow: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: T.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
  },
  howStep: { flex: 1, alignItems: "center", gap: 4 },
  howIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,90,31,0.14)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  howNum: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  howNumText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  howTitle: { color: T.text, fontSize: 12.5, fontWeight: "800", textAlign: "center" },
  howText: { color: T.muted, fontSize: 11, lineHeight: 14, textAlign: "center" },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    gap: 12,
  },
  section: {
    flexShrink: 1,
    color: T.text,
    fontSize: 17,
    fontWeight: "800",
    lineHeight: 24,
    paddingRight: 4,
    includeFontPadding: false,
  },
  seeAll: { color: T.muted, fontSize: 13, fontWeight: "600" },
  meta: { color: T.muted, fontSize: 13, fontWeight: "500", lineHeight: 18 },
  requestCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: T.card,
    borderRadius: 22,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
  },
  cardBody: { flex: 1, gap: 5, minWidth: 0, paddingTop: 1 },
  cardTitle: { color: T.text, fontSize: 15.5, fontWeight: "700" },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    gap: 8,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeActive: { backgroundColor: T.activeBg },
  badgeMuted: { backgroundColor: "rgba(170,180,200,0.12)" },
  badgeText: { fontSize: 12, fontWeight: "700" },
  contactBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.contactBorder,
    backgroundColor: T.cardSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  contactText: { color: T.text, fontWeight: "700", fontSize: 12.5 },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: T.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
  },
  filterChipOn: {
    backgroundColor: T.activeBg,
    borderColor: "rgba(0,214,165,0.35)",
  },
  filterText: { color: T.muted, fontSize: 12, fontWeight: "700" },
  filterTextOn: { color: T.activeFg },
});

const STYLES = {
  light: makeStyles(TOKENS.light),
  dark: makeStyles(TOKENS.dark),
};

export function useWantedTheme() {
  const theme = usePrefs((state) => state.theme);
  return { T: TOKENS[theme], styles: STYLES[theme] };
}
