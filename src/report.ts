import { create } from "zustand";

import { useSession } from "@/src/session";

/** Ce qu'on peut signaler (même liste que le serveur). */
export type ReportTarget =
  | "PRODUCT"
  | "SHOP"
  | "USER"
  | "STORY"
  | "LIVE"
  | "COMMENT"
  | "LIVE_CHAT"
  | "MESSAGE"
  | "CONVERSATION"
  | "WANTED"
  | "EVENT";

/** Motifs, du plus grave au plus général (copie de shop/src/lib/content-reports-shared.ts). */
export const REPORT_REASONS = [
  { code: "MINOR_SAFETY", label: "Mise en danger d’un mineur" },
  { code: "SEXUAL", label: "Nudité ou contenu sexuel" },
  { code: "VIOLENCE", label: "Violence, menaces ou incitation" },
  { code: "HATE", label: "Haine, harcèlement ou insultes" },
  { code: "SCAM", label: "Arnaque, fraude ou paiement hors Kwetu Shop" },
  { code: "PROHIBITED", label: "Produit interdit ou dangereux" },
  { code: "COUNTERFEIT", label: "Contrefaçon" },
  { code: "IMPERSONATION", label: "Usurpation d’identité ou faux compte" },
  { code: "IP", label: "Atteinte à mes droits (marque, photo, auteur)" },
  { code: "PRIVACY", label: "Publication de données personnelles" },
  { code: "SPAM", label: "Spam ou publicité trompeuse" },
  { code: "OTHER", label: "Autre problème" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["code"];

export const REPORT_TITLES: Record<ReportTarget, string> = {
  PRODUCT: "Signaler ce produit",
  SHOP: "Signaler cette boutique",
  USER: "Signaler ce compte",
  STORY: "Signaler cette story",
  LIVE: "Signaler ce live",
  COMMENT: "Signaler ce commentaire",
  LIVE_CHAT: "Signaler ce message",
  MESSAGE: "Signaler ce message",
  CONVERSATION: "Signaler cette conversation",
  WANTED: "Signaler cette demande",
  EVENT: "Signaler cet événement",
};

export type ReportRequest = {
  type: ReportTarget;
  id: string;
  /** Nom affiché sous le titre (produit, boutique…). */
  label?: string | null;
};

type ReportState = {
  current: ReportRequest | null;
  open: (request: ReportRequest) => void;
  close: () => void;
};

/** Feuille « Signaler » unique, montée dans app/_layout.tsx. */
export const useReport = create<ReportState>((set) => ({
  current: null,
  open: (request) => set({ current: request }),
  close: () => set({ current: null }),
}));

/**
 * Ouvre la feuille « Signaler » depuis n'importe quel écran.
 * Sans compte : ouvre la connexion à la place (signaler demande un compte).
 */
export function openReport(request: ReportRequest) {
  const session = useSession.getState();
  if (!session.token) {
    session.openAuth();
    return;
  }
  useReport.getState().open(request);
}
