import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { showToast } from "@/src/toast";

/** Étiquette de colis (QR ou code « SS-… »), et non le code de remise d'un client. */
export const isParcelLabel = (value: string) => /^(SHIPSHOP-PARCEL:|SS-)/i.test(value.trim());

/** Envoi groupé : la boutique qui expédie enregistre le colis apporté par le livreur. */
export async function receiveParcel(label: string) {
  try {
    const { received } = await api<{ received: { from: string } }>("/api/shops/collect", {
      method: "POST",
      body: JSON.stringify({ label: label.trim() }),
    });
    showToast(`Colis de ${received.from} reçu`, "success");
    return true;
  } catch (cause) {
    showToast(friendlyError(cause, "Enregistrement impossible"), "error");
    return false;
  }
}
