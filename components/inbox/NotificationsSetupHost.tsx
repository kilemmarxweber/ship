/**
 * Ouvre l'accueil des notifications sur la première page (« / »), une fois
 * par compte : après les questions obligatoires (date de naissance, CGU),
 * jamais par-dessus la connexion ni l'écran « Compte créé ! ».
 */
import { useQuery } from "@tanstack/react-query";
import { router, usePathname, type Href } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { api } from "@/src/api";
import { notifySetupDone } from "@/src/notify-setup";
import { useSession } from "@/src/session";

/** Laisse la première page s'afficher avant d'ouvrir l'écran. */
const DELAY_MS = 2500;

type SetupProfile = {
  user?: { id?: string } | null;
  needsBirthDate?: boolean;
  needsTerms?: boolean;
};

export function NotificationsSetupHost() {
  const token = useSession((state) => state.token);
  const authOpen = useSession((state) => state.authOpen);
  const welcome = useSession((state) => state.welcome);
  const pathname = usePathname();
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<SetupProfile>("/api/profile"),
  });
  const userId = token ? (profile.data?.user?.id ?? null) : null;
  const waiting =
    profile.data?.needsBirthDate === true || profile.data?.needsTerms === true;
  /** Une fois par lancement : fermé sans choisir, il revient au suivant. */
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "web" || !userId || waiting || authOpen || welcome) {
      return;
    }
    if (pathname !== "/" || opened.current === userId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void notifySetupDone(userId).then((done) => {
      if (!alive || done) return;
      timer = setTimeout(() => {
        opened.current = userId;
        router.push("/notifications-onboarding" as Href);
      }, DELAY_MS);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [authOpen, pathname, userId, waiting, welcome]);

  return null;
}
