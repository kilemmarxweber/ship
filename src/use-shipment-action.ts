import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api, ApiError } from "@/src/api";
import { friendlyError } from "@/src/errors";
import type { ShipmentDetail } from "@/src/shipments";
import { showToast } from "@/src/toast";
import type { PinContext } from "@/src/wallet-pin-prompt";

export type ShipmentFailure = {
  message: string;
  /** Solde insuffisant : ce qu'il manque pour payer. */
  missingCents: number | null;
};

/** Exécute une action sur une expédition. Le serveur vérifie le droit, l'étape et le montant. */
export function useShipmentAction(id: string) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ShipmentFailure | null>(null);

  async function run(body: object, done: string, pin?: PinContext): Promise<ShipmentDetail | null> {
    setBusy(true);
    setFailure(null);
    try {
      const { shipment } = await api<{ shipment: ShipmentDetail }>(`/api/shipments/${id}`, {
        method: "POST",
        body: JSON.stringify(body),
        pin,
      });
      showToast(done, "success");
      return shipment;
    } catch (cause) {
      const offline = !(cause instanceof ApiError) || cause.status === 0;
      const { needed, balance } = cause instanceof ApiError ? cause.body : {};
      setFailure({
        message: offline
          ? "Connexion interrompue : vérifie l’état du colis avant de recommencer."
          : friendlyError(cause, "Opération impossible pour le moment"),
        missingCents:
          cause instanceof ApiError && cause.status === 402
            ? Math.max(0, (Number(needed) || 0) - (Number(balance) || 0))
            : null,
      });
      return null;
    } finally {
      setBusy(false);
      // Même après un échec : l'étape a pu changer entre-temps.
      for (const key of ["shipment", "shipments", "order", "orders", "seller-orders", "wallet"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
  }

  return { run, busy, failure, clear: () => setFailure(null) };
}
