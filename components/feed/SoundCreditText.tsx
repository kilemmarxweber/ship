import { useEffect, useState } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";

import { api } from "@/src/api";

type Credit = { line: string } | null;

/** Crédits déjà lus (une requête par son, gardée pendant la session). */
const cache = new Map<string, Credit>();
const pending = new Map<string, Promise<Credit>>();

function loadCredit(id: string): Promise<Credit> {
  const known = cache.get(id);
  if (known !== undefined) return Promise.resolve(known);
  let request = pending.get(id);
  if (!request) {
    request = api<{ credit: Credit }>(`/api/soundtracks/credit?id=${encodeURIComponent(id)}`)
      .then((json) => json.credit ?? null)
      .catch(() => null)
      .then((credit) => {
        cache.set(id, credit);
        pending.delete(id);
        return credit;
      });
    pending.set(id, request);
  }
  return request;
}

/**
 * « ♪ Titre — Artiste · CC BY 4.0 » : attribution d'une musique libre
 * (sinon le titre seul, ou le texte de repli).
 */
export function SoundCreditText({
  soundtrackId,
  title,
  fallback,
  style,
}: {
  soundtrackId?: string | null;
  title?: string | null;
  fallback: string;
  style?: StyleProp<TextStyle>;
}) {
  const [loaded, setLoaded] = useState<{ id: string; credit: Credit } | null>(() =>
    soundtrackId && cache.has(soundtrackId) ? { id: soundtrackId, credit: cache.get(soundtrackId)! } : null,
  );
  useEffect(() => {
    if (!soundtrackId) return;
    let alive = true;
    void loadCredit(soundtrackId).then((credit) => {
      if (alive) setLoaded({ id: soundtrackId, credit });
    });
    return () => {
      alive = false;
    };
  }, [soundtrackId]);
  const credit = loaded && loaded.id === soundtrackId ? loaded.credit : null;
  return (
    <Text style={style} numberOfLines={1}>
      ♪ {credit?.line ?? title ?? fallback}
    </Text>
  );
}
