export type ShopSocialLinks = {
  tiktokUrl?: string | null;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  xUrl?: string | null;
};

export type SocialKind = "tiktok" | "instagram" | "facebook" | "x";

export const SOCIALS: {
  kind: SocialKind;
  field: keyof ShopSocialLinks;
  label: string;
  icon: "logo-tiktok" | "logo-instagram" | "logo-facebook" | "logo-x";
  example: string;
  hosts: string[];
}[] = [
  {
    kind: "tiktok",
    field: "tiktokUrl",
    label: "TikTok",
    icon: "logo-tiktok",
    example: "@compte ou lien",
    hosts: ["tiktok.com", "vm.tiktok.com", "vt.tiktok.com"],
  },
  {
    kind: "instagram",
    field: "instagramUrl",
    label: "Instagram",
    icon: "logo-instagram",
    example: "@compte ou lien",
    hosts: ["instagram.com"],
  },
  {
    kind: "facebook",
    field: "facebookUrl",
    label: "Facebook",
    icon: "logo-facebook",
    example: "nom de page ou lien",
    hosts: ["facebook.com", "m.facebook.com", "web.facebook.com", "fb.com"],
  },
  {
    kind: "x",
    field: "xUrl",
    label: "X",
    icon: "logo-x",
    example: "@compte ou lien",
    hosts: ["x.com", "twitter.com", "mobile.twitter.com"],
  },
];

/**
 * Lien collé sans « https:// » (« tiktok.com/@amina ») : complété, sinon le
 * serveur le prendrait pour un nom de compte.
 */
export function tidySocial(value: string) {
  const raw = value.trim();
  return /^([a-z0-9-]+\.)+[a-z]{2,}\//i.test(raw) ? `https://${raw}` : raw;
}

/** Message si le réseau ne reconnaîtrait pas la saisie ; null si elle va. */
export function socialError(kind: SocialKind, value: string): string | null {
  const raw = tidySocial(value);
  if (!raw) return null;
  const social = SOCIALS.find((item) => item.kind === kind);
  if (!social) return null;
  if (/^https?:\/\//i.test(raw)) {
    const host = raw
      .replace(/^https?:\/\//i, "")
      .split(/[/?#]/)[0]
      .toLowerCase()
      .replace(/^www\./, "");
    return social.hosts.includes(host)
      ? null
      : `Ce lien n’est pas un lien ${social.label}`;
  }
  return /^@?[^\s@/]{1,80}$/.test(raw)
    ? null
    : "Écris le nom du compte sans espace, ou colle le lien";
}

/** Payload optionnel pour création / édition boutique. */
export function shopSocialPayload(input: {
  tiktok?: string;
  facebook?: string;
  instagram?: string;
  x?: string;
}): ShopSocialLinks {
  const clean = (value = "") => tidySocial(value) || null;
  return {
    tiktokUrl: clean(input.tiktok),
    facebookUrl: clean(input.facebook),
    instagramUrl: clean(input.instagram),
    xUrl: clean(input.x),
  };
}
