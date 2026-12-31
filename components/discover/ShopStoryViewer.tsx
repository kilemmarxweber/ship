import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useEffect, useMemo } from "react";

import { StoryViewer } from "@/components/discover/StoryViewer";
import { askConfirm } from "@/src/confirm";
import { friendlyError } from "@/src/errors";
import {
  deleteShopStory,
  shopStoriesKey,
  toViewerStories,
  useShopStories,
  type ShopStoriesPayload,
} from "@/src/shop-stories";
import { openReport } from "@/src/report";
import { showToast } from "@/src/toast";

/**
 * Stories d'une seule boutique (vendeur ou utilisateur connecté), lancées
 * depuis l'avatar du mur ou depuis « Ma story ».
 */
export function ShopStoryViewer({
  shopId,
  fallbackName,
  fallbackLogoUrl,
  onClose,
}: {
  /** null = fermé. */
  shopId: string | null;
  fallbackName?: string;
  fallbackLogoUrl?: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const query = useShopStories(shopId);
  const data = shopId ? query.data : undefined;
  const stories = useMemo(
    () => toViewerStories(data?.stories ?? []),
    [data?.stories],
  );

  // Rien à montrer une fois chargé : on referme sans écran noir.
  useEffect(() => {
    if (!shopId || query.isLoading) return;
    if (query.isError) {
      showToast("Stories indisponibles", "error");
      onClose();
    } else if (data && stories.length === 0) {
      onClose();
    }
  }, [data, onClose, query.isError, query.isLoading, shopId, stories.length]);

  async function remove(storyId: string) {
    if (!shopId) return;
    const sure = await askConfirm({ title: "Retirer cette story ?", confirmLabel: "Retirer" });
    if (!sure) return;
    const key = shopStoriesKey(shopId);
    const before = queryClient.getQueryData<ShopStoriesPayload>(key);
    queryClient.setQueryData<ShopStoriesPayload>(key, (old) =>
      old
        ? { ...old, stories: old.stories.filter((row) => row.id !== storyId) }
        : old,
    );
    try {
      await deleteShopStory(storyId);
      showToast("Story retirée", "success");
      void queryClient.invalidateQueries({ queryKey: ["story-shops"] });
    } catch (cause) {
      queryClient.setQueryData(key, before);
      showToast(
        cause instanceof Error
          ? friendlyError(cause)
          : "Suppression impossible",
        "error",
      );
    }
  }

  const open = Boolean(shopId) && stories.length > 0;
  const canManage = Boolean(data?.canPost);

  return (
    <StoryViewer
      stories={stories}
      startIndex={open ? 0 : null}
      onClose={onClose}
      author={{
        name: data?.shop.name ?? fallbackName ?? "Business",
        logoUrl: data?.shop.logoUrl ?? fallbackLogoUrl,
        canManage,
        onDelete: canManage ? (id) => void remove(id) : undefined,
        onReport: canManage
          ? undefined
          : (id) => {
              // Ferme la story d'abord : une seule fenêtre modale à la fois.
              onClose();
              openReport({
                type: "STORY",
                id,
                label: `Story de ${data?.shop.name ?? fallbackName ?? "le Business"}`,
              });
            },
        onAdd: canManage
          ? () => {
              onClose();
              router.push(
                `/publish?mode=sell&shopId=${encodeURIComponent(shopId!)}` as Href,
              );
            }
          : undefined,
      }}
    />
  );
}
