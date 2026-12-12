import { LegalArticle } from "@/components/legal/LegalArticle";
import {
  HELP_SLUGS,
  POLICY_SLUGS,
  useLegalDoc,
  type LegalSlug,
} from "@/src/legal";

/** Écran d'un document : copie embarquée, mise à jour par /api/legal. */
export function LegalDocScreen({ slug }: { slug: LegalSlug }) {
  const doc = useLegalDoc(slug);
  const related: LegalSlug[] = HELP_SLUGS.includes(slug)
    ? [...HELP_SLUGS, "cgu"]
    : [...POLICY_SLUGS, "lexique"];
  return (
    <LegalArticle
      doc={doc}
      searchable={slug === "lexique"}
      related={related}
    />
  );
}
