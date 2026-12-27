import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import {
  LEGAL_DOCS,
  type LegalDoc,
  type LegalSlug,
} from "@/src/legal-content";

export {
  HELP_SLUGS,
  LEGAL_DOCS,
  POLICY_SLUGS,
  formatLegalDate,
  isLegalSlug,
  type LegalDoc,
  type LegalSection,
  type LegalSlug,
} from "@/src/legal-content";

/** Une réponse /api/legal/:slug utilisable (même forme que la copie embarquée). */
function isLegalDoc(value: unknown, slug: LegalSlug): value is LegalDoc {
  const doc = value as Partial<LegalDoc> | null;
  return Boolean(
    doc &&
      doc.slug === slug &&
      typeof doc.title === "string" &&
      typeof doc.updatedAt === "string" &&
      Array.isArray(doc.sections) &&
      doc.sections.every(
        (s) => typeof s?.title === "string" && Array.isArray(s.body),
      ),
  );
}

/**
 * Texte légal à afficher : la copie embarquée tout de suite, remplacée par la
 * version du serveur si elle est plus récente (un texte corrigé ou un taux
 * changé dans les réglages s'affiche sans nouvelle version de l'app). Hors ligne ou serveur ancien : copie embarquée.
 */
export function useLegalDoc(slug: LegalSlug): LegalDoc {
  const bundled = LEGAL_DOCS[slug];
  const query = useQuery({
    queryKey: ["legal-doc", slug],
    queryFn: () => api<unknown>(`/api/legal/${slug}`),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const remote = query.data;
  if (isLegalDoc(remote, slug) && remote.updatedAt >= bundled.updatedAt) {
    return remote;
  }
  return bundled;
}
