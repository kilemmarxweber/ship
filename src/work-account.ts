/**
 * Compte de travail : livreur ou responsable d'un partenaire de livraison.
 * Aucun n'ouvre de boutique. Le livreur achète comme tout le monde ; le
 * partenaire suit ses livraisons et consulte « Découvrir » sans acheter. Le
 * serveur applique la règle ; ici on adapte seulement ce qui est affiché.
 */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { api } from "@/src/api";
import { snapshotGet, snapshotSet } from "@/src/offline/db";
import { useSession } from "@/src/session";

export type WorkAccount = {
  /** Espace montré au profil ; null : profil acheteur ou vendeur habituel. */
  role: "courier" | "partner" | null;
  courier: boolean;
  partner: boolean;
  canOpenShop: boolean;
  /** Faux pour un partenaire (absent : ancien serveur). */
  canBuy?: boolean;
  /** Boutique fermée : pourquoi ce compte n'en ouvre pas une autre. */
  closedShopMessage?: string | null;
};

const accountKey = (token: string) => `work.account:${token}`;

/**
 * Rôle du compte. Tant que le serveur n'a pas répondu (lancement, hors ligne),
 * le dernier rôle connu sert : un livreur ne voit pas passer le profil vendeur.
 */
export function useWorkAccount() {
  const token = useSession((state) => state.token);
  const saved = useMemo(
    () => (token ? snapshotGet<WorkAccount>(accountKey(token)) : null),
    [token],
  );
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<{ work?: WorkAccount }>("/api/profile"),
  });
  return {
    work: profile.data ? (profile.data.work ?? null) : saved,
    /** Rôle encore inconnu (premier chargement). */
    loading: Boolean(token) && !saved && profile.isLoading,
  };
}

/** `known` : rôle donné par le serveur, et non repris du dernier lancement. */
const usePartnerStore = create<{ partner: boolean; known: boolean }>(() => ({
  partner: false,
  known: false,
}));

const partnerKey = (token: string) => `work.partner:${token}`;

/**
 * Compte partenaire : pas d'achat, pas d'abonnement, pas de « Pour toi ». Lu
 * par les cartes et les fiches ; une seule requête, faite par WorkAccountSync.
 */
export function usePartnerAccount() {
  return usePartnerStore((state) => state.partner);
}

/** Lancement : dernier rôle connu, pour ne pas montrer l'accueil acheteur. */
export function restorePartnerAccount() {
  const token = useSession.getState().token;
  if (!token || usePartnerStore.getState().known) return;
  usePartnerStore.setState({ partner: snapshotGet<boolean>(partnerKey(token)) === true });
}

/** Tient le rôle à jour pour toute l'app (monté une fois, à la racine). */
export function WorkAccountSync() {
  const token = useSession((state) => state.token);
  const { work } = useWorkAccount();
  useEffect(() => {
    if (!token) {
      usePartnerStore.setState({ partner: false, known: false });
    } else if (work) {
      const partner = work.role === "partner";
      snapshotSet(partnerKey(token), partner);
      snapshotSet(accountKey(token), work);
      usePartnerStore.setState({ partner, known: true });
    } else {
      restorePartnerAccount();
    }
  }, [token, work]);
  return null;
}

/** Pourquoi ce compte n'ouvre pas de boutique, ou null s'il le peut. */
export function noShopReason(work: WorkAccount | null) {
  if (!work || work.canOpenShop) return null;
  return work.courier && work.role !== "partner"
    ? "Ce compte est un compte livreur : il ne peut pas ouvrir de Business. Tu peux acheter et commander normalement."
    : "Ce compte gère un partenaire de livraison : il ne peut pas ouvrir de Business.";
}
