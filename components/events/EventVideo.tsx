import { useEffect, useState, type ComponentType } from "react";
import { Text } from "react-native";

import { isLiveRtcAvailable } from "@/src/live-rtc";

export type EventVideoProps = {
  url: string;
  token: string;
  /** La salle s'est fermée : minutes finies, direct terminé ou réseau coupé. */
  onDisconnected: () => void;
};

/** Le module vidéo natif n'est chargé que s'il existe (pas dans Expo Go). */
export function EventVideo(props: EventVideoProps) {
  const [Native, setNative] = useState<ComponentType<EventVideoProps> | null>(null);
  const available = isLiveRtcAvailable();

  useEffect(() => {
    if (!available) return;
    let alive = true;
    void import("@/components/events/EventVideoNative")
      .then((mod) => alive && setNative(() => mod.EventVideoNative))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [available]);

  if (Native) return <Native {...props} />;
  return (
    <Text style={{ color: "#fff", textAlign: "center", paddingHorizontal: 24 }}>
      {available ? "Connexion au direct…" : "Le direct demande l’application installée."}
    </Text>
  );
}
