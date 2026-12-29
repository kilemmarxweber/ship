/** Code PIN du portefeuille : état, création, oubli, gel et appareils. */
import { api } from "@/src/api";

export type PinStatus = {
  hasPin: boolean;
  /** Le compte a un mot de passe : il sert de preuve, sinon un code envoyé. */
  hasPassword: boolean;
  /** Où part le code de vérification. */
  codeBy?: "email" | "phone";
  disabled?: boolean;
  frozen?: boolean;
  lockedUntil?: string | null;
  attemptsLeft?: number;
  pendingResetAt?: string | null;
  /** Un nouveau code attend la validation d'un admin Kwetu Shop. */
  reviewPending?: boolean;
  withdrawHoldUntil?: string | null;
  withdrawBlocked?: boolean;
};

export type PinDevice = {
  id: string;
  label: string | null;
  current: boolean;
  lastSeenAt: string;
  revokedAt: string | null;
  /** Absents avec un serveur pas encore à jour. */
  lastAction?: string | null;
  lastActionAt?: string | null;
};

export type PinProof = { currentPassword?: string; securityCode?: string };

/** Suite d'un changement de code : `reviewPending`, un admin doit le valider. */
export type PinChange = { pendingResetAt?: string | null; reviewPending?: boolean };

const send = <T>(path: string, method: string, body?: object, pin?: string) =>
  api<T>(path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: pin ? { "X-Wallet-Pin": pin } : undefined,
  });

export const pinApi = {
  status: () => api<PinStatus>("/api/wallet/pin"),
  /** Vérifie seulement le mot de passe : rien n'est enregistré. */
  checkPassword: (currentPassword: string) =>
    send("/api/wallet/pin", "POST", { check: true, currentPassword }),
  create: (pin: string, proof: PinProof) =>
    send("/api/wallet/pin", "POST", { pin, confirmPin: pin, ...proof }),
  change: (currentPin: string, pin: string) =>
    send<PinChange>("/api/wallet/pin", "PATCH", { currentPin, pin, confirmPin: pin }),
  reset: (pin: string, proof: PinProof) =>
    send<PinChange>("/api/wallet/pin/reset", "POST", { pin, confirmPin: pin, ...proof }),
  /** Lien « Annuler la demande » de l'e-mail : sert sans être connecté. */
  resetLink: (token: string) =>
    api<PinChange>(`/api/wallet/pin/reset/${encodeURIComponent(token)}`),
  cancelByLink: (token: string) =>
    send<PinChange>(`/api/wallet/pin/reset/${encodeURIComponent(token)}`, "DELETE"),
  cancelReset: () => send("/api/wallet/pin/reset", "DELETE"),
  /** `email` : adresse masquée, ou null si le code est parti au téléphone. */
  sendCode: (purpose: "create" | "reset") => send<{ email?: string | null }>("/api/wallet/pin/code", "POST", { purpose }),
  freeze: () => send("/api/wallet/freeze", "POST"),
  unfreeze: (pin: string) => send("/api/wallet/freeze", "DELETE", undefined, pin),
  devices: (page: number) =>
    api<{ devices: PinDevice[]; page?: number; pages?: number }>(`/api/wallet/devices?page=${page}`),
  device: (id: string, action: "revoke" | "restore", pin: string) =>
    send(`/api/wallet/devices/${encodeURIComponent(id)}`, "POST", { action }, pin),
};

export function pinDate(value: string) {
  return new Date(value).toLocaleString("fr-FR", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}
