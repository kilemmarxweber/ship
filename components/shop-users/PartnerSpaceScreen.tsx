/**
 * Espace partenaire : les responsables d'une société de livraison gèrent
 * leurs livreurs ; l'équipe Kuetu Shop crée et gère tous les partenaires.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { ScreenState } from "@/components/shop-users/DetailScroll";
import { PartnerDetailScreen } from "@/components/shop-users/PartnerDetailScreen";
import { PartnerInfoSheet } from "@/components/shop-users/PartnerForms";
import { PeopleList } from "@/components/shop-users/PeopleList";
import { FleetRow, PartnerRow } from "@/components/shop-users/rows";
import { ActionButton, EmptyState, Loading } from "@/components/shop-users/ui";
import { friendlyError } from "@/src/errors";
import { useSession } from "@/src/session";
import { partnersApi, screenHref, type Courier, type Partner } from "@/src/shop-users";
import { showToast } from "@/src/toast";

const NO_FILTERS = { q: "", status: "all", joined: "all", kind: "all" } as const;

/** `onSettings` : profil d'un compte partenaire, avec ⚙ ; `tab` : son accueil. */
export function PartnerSpaceScreen({ onSettings, tab }: { onSettings?: () => void; tab?: boolean }) {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  const roleQ = useQuery({
    queryKey: ["partners-mine", token ?? "guest"],
    enabled: Boolean(token) && !id,
    queryFn: () => partnersApi.list({ ...NO_FILTERS }, 1),
  });

  if (id) return <PartnerDetailScreen id={id} />;
  if (!token) {
    return (
      <ScreenState>
        <EmptyState icon="lock-closed" title="Connectez-vous" body="L’espace partenaire demande un compte." />
      </ScreenState>
    );
  }
  if (roleQ.isLoading) {
    return (
      <ScreenState>
        <Loading />
      </ScreenState>
    );
  }
  const role = roleQ.data?.role ?? "none";
  // Un responsable d'un seul partenaire arrive directement sur sa fiche.
  if (role === "partner" && roleQ.data?.total === 1 && roleQ.data.items[0]) {
    return <PartnerDetailScreen id={roleQ.data.items[0].id} onSettings={onSettings} tab={tab} />;
  }

  return (
    <>
      <PeopleList<Partner>
        tab={tab}
        title={role === "platform" ? "Partenaires de livraison" : "Mon espace partenaire"}
        subtitle={
          role === "platform"
            ? "Créez les partenaires, suivez leurs livreurs et gérez les partenariats."
            : "Les sociétés de livraison que vous gérez."
        }
        queryKey={["partners-mine-list"]}
        fetchPage={(filters, page) => partnersApi.list(filters, page)}
        searchPlaceholder="Nom, responsable ou zone"
        emptyTitle={role === "none" ? "Aucun partenaire" : "Aucun partenaire pour l’instant"}
        emptyBody={
          role === "none"
            ? "Votre compte ne gère aucune société de livraison. L’équipe Kuetu Shop ouvre l’accès aux partenaires."
            : undefined
        }
        headerExtra={
          role === "platform" ? (
            <ActionButton icon="add-circle" label="Créer un partenaire" onPress={() => setCreating(true)} />
          ) : onSettings ? (
            <ActionButton icon="settings" label="Paramètres et confidentialité" tone="grey" onPress={onSettings} />
          ) : undefined
        }
        renderItem={(partner) => (
          <PartnerRow
            partner={partner}
            onPress={() => router.push(screenHref("/partner", { id: partner.id }))}
          />
        )}
      />
      {creating ? (
        <PartnerInfoSheet
          open
          legal
          detailed={Boolean(roleQ.data?.detailed)}
          busy={busy}
          onClose={() => setCreating(false)}
          onSubmit={(input) => {
            setBusy(true);
            void partnersApi
              .create({ ...input, legalName: input.legalName ?? "" })
              .then((res) => {
                setCreating(false);
                void queryClient.invalidateQueries({ queryKey: ["partners-mine-list"] });
                showToast("Partenaire créé", "success");
                router.push(screenHref("/partner", { id: res.partner.id }));
              })
              .catch((error: unknown) => showToast(friendlyError(error, "Création impossible"), "error"))
              .finally(() => setBusy(false));
          }}
        />
      ) : null}
    </>
  );
}

/** Tous les livreurs d'un partenaire, avec recherche et filtres. */
export function PartnerCouriersScreen() {
  const params = useLocalSearchParams<{ partner?: string }>();
  const partnerId = typeof params.partner === "string" ? params.partner : "";
  if (!partnerId) {
    return (
      <ScreenState>
        <EmptyState icon="alert-circle" title="Lien invalide" />
      </ScreenState>
    );
  }
  return (
    <PeopleList<Courier>
      title="Livreurs du partenaire"
      subtitle="Recherchez, filtrez et ouvrez la fiche d’un livreur."
      queryKey={["partner-couriers", partnerId]}
      fetchPage={(filters, page) => partnersApi.couriers(partnerId, filters, page)}
      searchPlaceholder="Nom, téléphone ou e-mail"
      emptyTitle="Aucun livreur"
      emptyBody="Ajoutez vos livreurs depuis la fiche du partenaire."
      kindFilter
      renderItem={(courier) => (
        <FleetRow
          courier={courier}
          onPress={() => router.push(screenHref("/partner/courier", { partner: partnerId, id: courier.id }))}
        />
      )}
    />
  );
}
