/** Code PIN du portefeuille : état, création, oubli, gel et appareils. */
import { api } from "@/src/api";

export type PinStatus = {
  hasPin: boolean;
  /** Le compte a un mot de passe : il sert de preuve, sinon un code envoyé. */
  hasPassword: boolean;
  disabled?: boolean;
  frozen?: boolean;
  lockedUntil?: string | null;
  attemptsLeft?: number;
  pendingResetAt?: string | null;
  withdrawHoldUntil?: string | null;
  withdrawBlocked?: boolean;
};

export type PinDevice = {
  id: string;
  label: string | null;
  current: boolean;
  lastSeenAt: string;
  revokedAt: string | null;
};

export type PinProof = { currentPassword?: string; securityCode?: string };

const send = <T>(path: string, method: string, body?: object, pin?: string) =>
  api<T>(path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: pin ? { "X-Wallet-Pin": pin } : undefined,
  });

export const pinApi = {
  status: () => api<PinStatus>("/api/wallet/pin"),
  create: (pin: string, proof: PinProof) =>
    send("/api/wallet/pin", "POST", { pin, confirmPin: pin, ...proof }),
  change: (currentPin: string, pin: string) =>
    send("/api/wallet/pin", "PATCH", { currentPin, pin, confirmPin: pin }),
  reset: (pin: string, proof: PinProof) =>
    send<{ pendingResetAt: string }>("/api/wallet/pin/reset", "POST", { pin, confirmPin: pin, ...proof }),
  cancelReset: () => send("/api/wallet/pin/reset", "DELETE"),
  sendCode: (purpose: "create" | "reset") => send("/api/wallet/pin/code", "POST", { purpose }),
  freeze: () => send("/api/wallet/freeze", "POST"),
  unfreeze: (pin: string) => send("/api/wallet/freeze", "DELETE", undefined, pin),
  devices: () => api<{ devices: PinDevice[] }>("/api/wallet/devices"),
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
