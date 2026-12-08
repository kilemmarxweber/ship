import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { mediaUrl } from "@/src/api";
import {
  challengeTheme,
  eventDateLabel,
  timeLeftLabel,
  type ChallengeTheme,
} from "@/src/challenge-theme";
import { formatMoney } from "@/src/format";
import type { GrowthChallenge } from "@/src/types";

/**
 * Carte plein écran du fil : « Challenges du moment », comme « Boutiques
 * près de toi ». Le 1er challenge est mis en avant ; chaque challenge prend
 * les couleurs de sa catégorie (Mode, Maison, Tech… ou Événement).
 */
export function ChallengesBoardCard({
  challenges,
  top,
  bottom,
  busyId,
  onJoin,
}: {
  challenges: GrowthChallenge[];
  top: number;
  bottom: number;
  busyId: string | null;
  onJoin: (challenge: GrowthChallenge) => void;
}) {
  const [featured, ...others] = challenges;
  if (!featured) return null;
  return (
    <View style={[styles.root, { paddingTop: top + 8, paddingBottom: bottom }]}>
      <View style={styles.head}>
        <Ionicons name="trophy" size={20} color="#FFB020" />
        <Text style={styles.title}>Challenges du moment</Text>
      </View>
      <Text style={styles.subtitle}>
        Relève un défi, gagne des points, découvre les événements
      </Text>
      <Featured
        challenge={featured}
        busy={busyId === featured.id}
        onJoin={() => onJoin(featured)}
      />
      <View style={styles.list}>
        {others.slice(0, 3).map((challenge) => (
          <CompactRow
            key={challenge.id}
            challenge={challenge}
            busy={busyId === challenge.id}
            onJoin={() => onJoin(challenge)}
          />
        ))}
      </View>
    </View>
  );
}

function ctaLabel(challenge: GrowthChallenge, small = false) {
  if (challenge.done) return challenge.event ? "Voir l’event" : "✓ Relevé";
  return challenge.event && !small ? "Je relève · Billets" : "Je relève";
}

function openEvent(challenge: GrowthChallenge) {
  if (challenge.event?.id) router.push(`/events/${challenge.event.id}` as Href);
}

function EventChip({
  challenge,
  theme,
}: {
  challenge: GrowthChallenge;
  theme: ChallengeTheme;
}) {
  const event = challenge.event;
  if (!event) return null;
  const when = eventDateLabel(event.startsAt);
  const price =
    event.fromPriceCents != null
      ? `dès ${formatMoney(event.fromPriceCents, event.currency)}`
      : null;
  return (
    <Pressable
      onPress={() => openEvent(challenge)}
      accessibilityLabel={`Événement ${event.title}`}
      style={[styles.eventChip, { borderColor: `${theme.accent}88` }]}
    >
      <Ionicons name="ticket" size={14} color={theme.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.eventTitle} numberOfLines={1}>
          {event.title}
        </Text>
        <Text style={styles.eventMeta} numberOfLines={1}>
          {[when, event.city, price].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={14} color="#ddd" />
    </Pressable>
  );
}

function Cta({
  challenge,
  theme,
  busy,
  small,
  onJoin,
}: {
  challenge: GrowthChallenge;
  theme: ChallengeTheme;
  busy: boolean;
  small?: boolean;
  onJoin: () => void;
}) {
  const done = challenge.done;
  return (
    <Pressable
      disabled={busy || (done && !challenge.event)}
      onPress={() => (done ? openEvent(challenge) : onJoin())}
      accessibilityLabel={`${ctaLabel(challenge)} : ${challenge.title}`}
      style={[
        small ? styles.ctaSmall : styles.cta,
        {
          backgroundColor: done ? "rgba(255,255,255,0.14)" : theme.accent,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={theme.onAccent} />
      ) : (
        <>
          {small && challenge.event && !done ? (
            <Ionicons name="ticket" size={12} color={theme.onAccent} />
          ) : null}
          <Text
            style={[
              small ? styles.ctaTextSmall : styles.ctaText,
              { color: done ? "#fff" : theme.onAccent },
            ]}
            numberOfLines={1}
          >
            {ctaLabel(challenge, small)}
          </Text>
        </>
      )}
    </Pressable>
  );
}

function Featured({
  challenge,
  busy,
  onJoin,
}: {
  challenge: GrowthChallenge;
  busy: boolean;
  onJoin: () => void;
}) {
  const theme = challengeTheme(challenge.category, Boolean(challenge.event));
  const cover = mediaUrl(
    challenge.coverUrl ?? challenge.event?.imageUrl ?? null,
  );
  const left = timeLeftLabel(challenge.endsAt);
  const faces = (challenge.participants ?? []).slice(0, 4);
  return (
    <LinearGradient
      colors={theme.gradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.featured}
    >
      {cover ? (
        <Image
          source={{ uri: cover }}
          style={styles.featuredCover}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ) : null}
      <LinearGradient
        colors={["transparent", theme.gradient[0]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.featuredShade}
        pointerEvents="none"
      />
      <View style={styles.featuredBody}>
        <View style={styles.chipRow}>
          <View style={[styles.catChip, { backgroundColor: theme.accent }]}>
            <Ionicons name={theme.icon} size={12} color={theme.onAccent} />
            <Text style={[styles.catText, { color: theme.onAccent }]}>
              {challenge.category && !challenge.event
                ? challenge.category
                : theme.label}
            </Text>
          </View>
          {left ? (
            <View style={styles.timeChip}>
              <Ionicons name="hourglass" size={11} color="#fff" />
              <Text style={styles.timeText}>{left}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.featuredTitle} numberOfLines={2}>
          {challenge.title}
        </Text>
        <Text style={styles.featuredText} numberOfLines={2}>
          {challenge.body}
        </Text>
        <EventChip challenge={challenge} theme={theme} />
        <View style={styles.footerRow}>
          <View style={styles.faces}>
            {faces.map((face, index) =>
              face.image ? (
                <Image
                  key={`${face.name}-${index}`}
                  source={{ uri: mediaUrl(face.image) ?? face.image }}
                  style={[styles.face, { marginLeft: index ? -8 : 0 }]}
                />
              ) : (
                <View
                  key={`${face.name}-${index}`}
                  style={[
                    styles.face,
                    styles.faceLetter,
                    { marginLeft: index ? -8 : 0 },
                  ]}
                >
                  <Text style={styles.faceText}>
                    {face.name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              ),
            )}
            <Text style={styles.count}>
              {challenge.completions > 0
                ? `${challenge.completions} participant${challenge.completions > 1 ? "s" : ""}`
                : "Sois le premier !"}
            </Text>
          </View>
          <Cta challenge={challenge} theme={theme} busy={busy} onJoin={onJoin} />
        </View>
      </View>
    </LinearGradient>
  );
}

function CompactRow({
  challenge,
  busy,
  onJoin,
}: {
  challenge: GrowthChallenge;
  busy: boolean;
  onJoin: () => void;
}) {
  const theme = challengeTheme(challenge.category, Boolean(challenge.event));
  const left = timeLeftLabel(challenge.endsAt);
  const when = challenge.event ? eventDateLabel(challenge.event.startsAt) : null;
  return (
    <LinearGradient
      colors={[`${theme.gradient[1]}55`, `${theme.gradient[0]}AA`]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[styles.row, { borderColor: `${theme.accent}44` }]}
    >
      <View style={[styles.rowIcon, { backgroundColor: theme.accent }]}>
        <Ionicons name={theme.icon} size={18} color={theme.onAccent} />
      </View>
      <Pressable
        style={styles.rowInfo}
        disabled={!challenge.event}
        onPress={() => openEvent(challenge)}
        accessibilityLabel={
          challenge.event ? `Événement ${challenge.event.title}` : undefined
        }
      >
        <Text style={styles.rowTitle} numberOfLines={1}>
          {challenge.title}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {challenge.event
            ? `🎟️ ${challenge.event.title}${when ? ` · ${when}` : ""}`
            : [theme.label, left, `${challenge.completions} participants`]
                .filter(Boolean)
                .join(" · ")}
        </Text>
      </Pressable>
      <Cta
        challenge={challenge}
        theme={theme}
        busy={busy}
        small
        onJoin={onJoin}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B0B10",
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: "#fff", fontSize: 22, fontWeight: "900" },
  subtitle: { color: "#aaa", fontSize: 13, marginTop: 4, fontWeight: "600" },
  featured: {
    marginTop: 14,
    borderRadius: 20,
    overflow: "hidden",
    minHeight: 280,
    justifyContent: "flex-end",
  },
  featuredCover: { ...StyleSheet.absoluteFill, opacity: 0.55 },
  featuredShade: { ...StyleSheet.absoluteFill },
  featuredBody: { padding: 14, gap: 8 },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  catText: { fontSize: 11, fontWeight: "900" },
  timeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  timeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  featuredTitle: { color: "#fff", fontSize: 21, fontWeight: "900" },
  featuredText: { color: "#eee", fontSize: 13, lineHeight: 18 },
  eventChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  eventTitle: { color: "#fff", fontSize: 13, fontWeight: "800" },
  eventMeta: { color: "#ddd", fontSize: 11, fontWeight: "600", marginTop: 1 },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  faces: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
  face: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  faceLetter: {
    backgroundColor: "#444",
    alignItems: "center",
    justifyContent: "center",
  },
  faceText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  count: { color: "#fff", fontSize: 12, fontWeight: "700", marginLeft: 8 },
  cta: {
    minWidth: 112,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 14, fontWeight: "900" },
  ctaSmall: {
    flexDirection: "row",
    gap: 4,
    minWidth: 84,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaTextSmall: { fontSize: 12, fontWeight: "900" },
  list: { marginTop: 10, gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowInfo: { flex: 1, minWidth: 0 },
  rowTitle: { color: "#fff", fontSize: 14, fontWeight: "800" },
  rowMeta: { color: "#ccc", fontSize: 11, fontWeight: "600", marginTop: 2 },
});
