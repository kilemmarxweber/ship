import { useState } from "react";

import {
  ShopLocationFields,
  shopLocationPayload,
  type ShopLocationDraft,
} from "@/components/seller/ShopLocationFields";
import { DrawerActions } from "@/components/ui/Drawer";
import { api } from "@/src/api";
import { friendlyError } from "@/src/errors";
import { splitShopAddress } from "@/src/shop-address";
import { showToast } from "@/src/toast";

export type ShopLocation = {
  slug: string;
  cityId?: string | null;
  commune?: string | null;
  quartier?: string | null;
  address?: string | null;
};

function draftOf(shop: ShopLocation): ShopLocationDraft {
  return {
    countryIso: null,
    cityId: shop.cityId ?? null,
    commune: shop.commune ?? "",
    quartier: shop.quartier ?? "",
    ...splitShopAddress(shop.address),
    gps: null,
  };
}

/** Ville et adresse de la boutique : elles décident de la livraison possible. */
export function ShopLocationEditor({
  shop,
  onSaved,
}: {
  shop: ShopLocation;
  onSaved: () => void | Promise<void>;
}) {
  const initial = draftOf(shop);
  const [draft, setDraft] = useState<ShopLocationDraft>(initial);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!draft.cityId) {
      setMissing(true);
      return;
    }
    setSaving(true);
    try {
      await api(`/api/shops/${encodeURIComponent(shop.slug)}`, {
        method: "PATCH",
        body: JSON.stringify(shopLocationPayload(draft)),
      });
      showToast("Localisation enregistrée", "success");
      await onSaved();
    } catch (cause) {
      showToast(cause instanceof Error ? friendlyError(cause) : "Modification impossible", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <ShopLocationFields value={draft} onChange={setDraft} showErrors={missing} withQuartier />
      <DrawerActions
        dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
        saving={saving}
        label="Enregistrer la localisation"
        onCancel={() => {
          setDraft(initial);
          setMissing(false);
        }}
        onSave={() => void save()}
      />
    </>
  );
}
