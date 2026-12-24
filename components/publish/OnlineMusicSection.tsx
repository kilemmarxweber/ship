import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { friendlyError } from "@/src/errors";
import type { LibrarySound } from "@/src/soundtrack-library";
import type { ThemeColors } from "@/src/theme";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import {
  formatDuration,
  importMusic,
  MUSIC_CATEGORIES,
  musicSound,
  PreviewOnlyError,
  readMusicFavorites,
  searchMusic,
  toggleMusicFavorite,
  tint,
  type ImportedTrack,
  type MusicItem,
} from "@/src/video-mix";

/** Préécoute d'un son, lue directement chez l'hébergeur (jamais copiée). */
function PreviewPlayer({ uri, onEnd }: { uri: string; onEnd: () => void }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    player.play();
    return () => {
      try {
        player.pause();
      } catch {
        /* lecteur déjà libéré */
      }
    };
  }, [player]);
  useEffect(() => {
    if (status.didJustFinish) onEnd();
  }, [onEnd, status.didJustFinish]);
  return status.isBuffering && !status.playing ? <ActivityIndicator size="small" /> : null;
}

/**
 * Section « Musique » de l'éditeur vidéo : sons réels d'Openverse (titre,
 * artiste ou catégorie), préécoute, licence et crédit, « Ajouter à ma
 * vidéo » seulement si la licence est confirmée chez l'hébergeur, sinon
 * « Préécoute seulement » avec le lien vers la page d'origine. Favoris
 * gardés sur l'appareil.
 */
export function OnlineMusicSection({
  onAdd,
  selectedSoundtrackId,
  paused = false,
}: {
  /** Morceau entier importé, prêt à poser sur la vidéo. */
  onAdd: (sound: LibrarySound, track: ImportedTrack, item: MusicItem) => void;
  selectedSoundtrackId?: string | null;
  /** Coupe la préécoute (aperçu de la vidéo relancé ailleurs). */
  paused?: boolean;
}) {
  const c = useColors();
  const styles = makeStyles(c);
  const [mode, setMode] = useState<"title" | "artist">("title");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<MusicItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<MusicItem[]>(() => readMusicFavorites());
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  /** Son importé depuis cette section : sourceKey → id du son. */
  const [added, setAdded] = useState<Record<string, string>>({});

  async function run(next: { q: string; mode: "title" | "artist"; category: string | null; page: number }) {
    if (!next.q.trim() && !next.category) {
      showToast("Tape un titre ou un artiste, ou choisis une catégorie", "info");
      return;
    }
    setLoading(true);
    setPreviewKey(null);
    try {
      const result = await searchMusic(next);
      setItems((current) => (next.page > 1 ? [...current, ...result.items] : result.items));
      setHasMore(result.hasMore);
      setPage(next.page);
      setSearched(true);
      setNote(
        result.error ??
          (next.page === 1 && result.items.length === 0
            ? "Aucune musique libre trouvée. Essaie un autre mot ou une autre catégorie."
            : null),
      );
    } catch (cause) {
      setNote(cause instanceof Error ? friendlyError(cause) : "Recherche impossible");
    } finally {
      setLoading(false);
    }
  }

  function submit() {
    void run({ q, mode, category, page: 1 });
  }

  function pickCategory(id: string) {
    const next = category === id ? null : id;
    setCategory(next);
    if (next || q.trim()) void run({ q, mode, category: next, page: 1 });
  }

  async function add(item: MusicItem) {
    setAddingKey(item.sourceKey);
    setPreviewKey(null);
    try {
      const track = await importMusic(item);
      setAdded((current) => ({ ...current, [item.sourceKey]: track.id }));
      onAdd(musicSound(track, item), track, item);
      showToast("Musique ajoutée — choisis le passage", "success");
    } catch (cause) {
      if (cause instanceof PreviewOnlyError) {
        setItems((current) =>
          current.map((row) =>
            row.sourceKey === item.sourceKey ? { ...row, addable: false, reason: cause.message.replace(/^Préécoute seulement : /, "") } : row,
          ),
        );
        showToast(cause.message, "info");
      } else {
        showToast(cause instanceof Error ? friendlyError(cause) : "Musique indisponible", "error");
      }
    } finally {
      setAddingKey(null);
    }
  }

  function openSource(item: MusicItem) {
    if (item.sourceUrl) void Linking.openURL(item.sourceUrl).catch(() => undefined);
  }

  function row(item: MusicItem) {
    const listening = previewKey === item.sourceKey && !paused;
    const fav = favorites.some((f) => f.sourceKey === item.sourceKey);
    const on = Boolean(selectedSoundtrackId && added[item.sourceKey] === selectedSoundtrackId);
    const meta = [item.artist, formatDuration(item.durationMs)].filter(Boolean).join(" · ");
    return (
      <View key={item.sourceKey} style={[styles.row, on && { borderColor: c.primary }]}>
        <View style={styles.rowTop}>
          {item.thumbnail ? (
            <Image source={{ uri: item.thumbnail }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, styles.thumbIcon]}>
              <Ionicons name="musical-notes" size={18} color={c.primary} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {meta}
            </Text>
            <View style={styles.badges}>
              <Text style={[styles.badge, item.addable ? styles.badgeOk : styles.badgeOff]}>
                {item.license?.label ?? item.licenseCode.toUpperCase()}
              </Text>
              <Text style={styles.provider} numberOfLines={1}>
                {item.provider}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => setPreviewKey((cur) => (cur === item.sourceKey ? null : item.sourceKey))}
            disabled={!item.audioUrl}
            hitSlop={8}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={listening ? "Arrêter la préécoute" : "Préécouter"}
          >
            {listening && item.audioUrl ? (
              <>
                <PreviewPlayer uri={item.audioUrl} onEnd={() => setPreviewKey(null)} />
                <Ionicons name="stop" size={18} color={c.primary} />
              </>
            ) : (
              <Ionicons name="play" size={18} color={item.audioUrl ? c.primary : c.textMuted} />
            )}
          </Pressable>
          <Pressable
            onPress={() => setFavorites(toggleMusicFavorite(item))}
            hitSlop={8}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
          >
            <Ionicons name={fav ? "heart" : "heart-outline"} size={20} color={fav ? c.primary : c.textMuted} />
          </Pressable>
        </View>
        {item.credit ? (
          <Text style={styles.credit} numberOfLines={2}>
            Crédit : {item.credit}
          </Text>
        ) : null}
        {item.addable ? (
          <Pressable
            style={[styles.addBtn, on && styles.addBtnOn]}
            disabled={addingKey !== null || on}
            onPress={() => void add(item)}
            accessibilityRole="button"
          >
            {addingKey === item.sourceKey ? (
              <ActivityIndicator color={c.primaryForeground} />
            ) : (
              <Ionicons name={on ? "checkmark" : "add"} size={16} color={c.primaryForeground} />
            )}
            <Text style={styles.addText}>
              {on ? "Sur ta vidéo" : addingKey === item.sourceKey ? "Préparation…" : "Ajouter à ma vidéo"}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.previewOnly}>
            <Text style={styles.previewText} numberOfLines={2}>
              Préécoute seulement{item.reason ? ` · ${item.reason}` : ""}
            </Text>
            {item.sourceUrl ? (
              <Pressable onPress={() => openSource(item)} hitSlop={8} accessibilityRole="link">
                <Text style={styles.link}>Voir la source</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Musique</Text>
      <Text style={styles.hint}>
        Musiques libres réelles (Openverse). Seules celles dont la licence est confirmée chez
        l’hébergeur peuvent être ajoutées ; le crédit est gardé avec ta vidéo.
      </Text>

      <View style={styles.modes}>
        {(["title", "artist"] as const).map((m) => (
          <Pressable
            key={m}
            onPress={() => setMode(m)}
            style={[styles.chip, mode === m && styles.chipOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m }}
          >
            <Text style={[styles.chipText, mode === m && styles.chipTextOn]}>
              {m === "title" ? "Titre" : "Artiste"}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.searchRow}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={mode === "title" ? "Titre de la musique" : "Nom de l’artiste"}
          placeholderTextColor={c.textMuted}
          style={styles.input}
          returnKeyType="search"
          onSubmitEditing={submit}
          autoCorrect={false}
        />
        <Pressable style={styles.searchBtn} disabled={loading} onPress={submit} accessibilityLabel="Chercher">
          {loading && page === 1 ? (
            <ActivityIndicator color={c.primaryForeground} />
          ) : (
            <Ionicons name="search" size={16} color={c.primaryForeground} />
          )}
        </Pressable>
      </View>

      <View style={styles.cats}>
        {MUSIC_CATEGORIES.map((cat) => {
          const on = category === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => pickCategory(cat.id)}
              style={[styles.chip, on && styles.chipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{cat.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {note ? <Text style={styles.hint}>{note}</Text> : null}
      {items.map(row)}
      {hasMore ? (
        <Pressable
          style={styles.more}
          disabled={loading}
          onPress={() => void run({ q, mode, category, page: page + 1 })}
          accessibilityRole="button"
        >
          {loading ? <ActivityIndicator color={c.primary} /> : <Text style={styles.link}>Plus de résultats</Text>}
        </Pressable>
      ) : null}

      {!searched || items.length === 0 ? (
        <>
          <Text style={[styles.heading, { marginTop: 8 }]}>Favoris</Text>
          {favorites.length ? (
            favorites.map(row)
          ) : (
            <Text style={styles.hint}>Touche le cœur d’une musique pour la retrouver ici.</Text>
          )}
        </>
      ) : null}
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: { gap: 10 },
    heading: { color: c.text, fontSize: 15, fontWeight: "700" },
    hint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    modes: { flexDirection: "row", gap: 8 },
    searchRow: { flexDirection: "row", gap: 8, alignItems: "center" },
    input: {
      flex: 1,
      minHeight: 42,
      borderRadius: 12,
      paddingHorizontal: 12,
      color: c.text,
      backgroundColor: c.fieldBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.fieldBorder,
    },
    searchBtn: {
      width: 44,
      height: 42,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.primary,
    },
    cats: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.cardBorder,
    },
    chipOn: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text, fontSize: 12, fontWeight: "600" },
    chipTextOn: { color: c.primaryForeground },
    row: {
      gap: 8,
      padding: 10,
      borderRadius: 14,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.cardBorder,
    },
    rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
    thumb: { width: 44, height: 44, borderRadius: 10 },
    thumbIcon: { alignItems: "center", justifyContent: "center", backgroundColor: tint(c.primary, 0.1) },
    title: { color: c.text, fontSize: 14, fontWeight: "600" },
    meta: { color: c.textMuted, fontSize: 12, marginTop: 1 },
    badges: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
    badge: {
      fontSize: 10,
      fontWeight: "700",
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      overflow: "hidden",
    },
    badgeOk: { color: c.emerald, backgroundColor: tint(c.emerald, 0.14) },
    badgeOff: { color: c.textMuted, backgroundColor: tint(c.textMuted, 0.16) },
    provider: { color: c.textMuted, fontSize: 10, flexShrink: 1 },
    iconBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center", flexDirection: "row" },
    credit: { color: c.textMuted, fontSize: 11, lineHeight: 15 },
    addBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 38,
      borderRadius: 10,
      backgroundColor: c.primary,
    },
    addBtnOn: { opacity: 0.75 },
    addText: { color: c.primaryForeground, fontSize: 13, fontWeight: "700" },
    previewOnly: { flexDirection: "row", alignItems: "center", gap: 10 },
    previewText: { flex: 1, color: c.textMuted, fontSize: 12 },
    link: { color: c.primary, fontSize: 13, fontWeight: "700" },
    more: { alignItems: "center", paddingVertical: 10 },
  });
}
