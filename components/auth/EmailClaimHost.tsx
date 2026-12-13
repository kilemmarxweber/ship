import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { EmailClaimSheet } from "@/components/auth/EmailClaimSheet";
import { api } from "@/src/api";
import {
  emailClaimSnoozed,
  snoozeEmailClaim,
  type ProfilePayload,
} from "@/src/email-claim";
import { useSession } from "@/src/session";

/**
 * Après une connexion sans e-mail (TikTok, Facebook sans adresse), propose une
 * fois de relier un e-mail vérifié. « Plus tard » met la question en pause 3 jours.
 */
export function EmailClaimHost() {
  const token = useSession((state) => state.token);
  const authOpen = useSession((state) => state.authOpen);
  const welcome = useSession((state) => state.welcome);
  const [snoozed, setSnoozed] = useState(emailClaimSnoozed);
  const [closed, setClosed] = useState(false);
  const profile = useQuery({
    queryKey: ["profile", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<ProfilePayload>("/api/profile"),
  });

  const open =
    Boolean(token) &&
    !authOpen &&
    // Pas par-dessus la page « Compte créé ! ».
    !welcome &&
    profile.data?.needsEmail === true &&
    // La date de naissance (obligatoire) passe d'abord.
    profile.data?.needsBirthDate !== true &&
    !snoozed &&
    !closed;

  return (
    <EmailClaimSheet
      open={open}
      provider={profile.data?.claimProvider}
      onClose={() => setClosed(true)}
      onLater={() => {
        snoozeEmailClaim();
        setSnoozed(true);
      }}
    />
  );
}
