/**
 * Génère les textes légaux publiés (app + site + API) à partir de docs/*.md.
 *
 *   node scripts/build-legal-content.mjs
 *
 * Écrit src/legal-content.ts (app) et, si le dépôt du site est à côté,
 * ../shop/src/lib/legal/content.ts : les deux fichiers sont identiques.
 *
 * Règles de publication :
 * - « [À VALIDER : X] » devient X ; tout autre crochet « [À …] » est retiré ;
 * - une ligne qui ne garde que son intitulé (« Siège : ») disparaît ;
 * - les citations (« > … ») restent internes ;
 * - « ### Titre » devient une ligne « # Titre » (sous-titre) ;
 * - les listes deviennent « • … », les tableaux « | intitulé | valeur… ».
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = join(root, "docs");

/** Ordre = ordre d'affichage dans les menus. */
const DOCS = [
  {
    slug: "aide",
    file: "07_Guide_d_utilisation.md",
    title: "Aide et guide d’utilisation",
    label: "Aide et guide",
  },
  {
    slug: "lexique",
    file: "06_Lexique_Kwetu_Shop.md",
    title: "Lexique Kwetu Shop",
    label: "Lexique Kwetu Shop",
  },
  {
    slug: "shiprewards",
    file: "05_Politique_vendeur.md",
    pick: "ShopRewards – ",
    title: "Programme ShopRewards",
    label: "Programme ShopRewards",
    intro:
      "Baisse un prix avec l’outil Réduction : tu gagnes des ShopPoints, du ShopCash à la réception et une mise en avant gratuite. Un simple changement de prix ne compte pas.",
  },
  {
    slug: "cgu",
    file: "02_CGU-1.md",
    title: "Conditions générales d’utilisation",
    label: "Conditions générales (CGU)",
  },
  {
    slug: "utilisation",
    file: "03_Politique_d_utilisation.md",
    title: "Politique d’utilisation",
    label: "Politique d’utilisation",
  },
  {
    slug: "confidentialite",
    file: "04_Politique_de_confidentialite.md",
    title: "Politique de confidentialité",
    label: "Confidentialité",
  },
  {
    slug: "vendeur",
    file: "05_Politique_vendeur.md",
    title: "Politique vendeur",
    label: "Politique vendeur",
  },
  {
    slug: "mentions-legales",
    file: "01_Mentions_legales.md",
    title: "Mentions légales",
    label: "Mentions légales",
  },
];

const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

function isoDate(french) {
  const m = /(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/i.exec(french);
  if (!m) throw new Error(`Date illisible : ${french}`);
  const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
  if (!month) throw new Error(`Mois inconnu : ${m[2]}`);
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** Texte publié : sans marqueurs internes ni balisage Markdown. */
function clean(text) {
  return text
    .replace(/\[À VALIDER : ([^\]]+)\]/g, "$1")
    .replace(/\s*\[À [^\]]*\]/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => (t === u ? u : `${t} (${u})`))
    .replace(/\\$/g, "")
    .replace(/'/g, "’")
    .replace(/\s+/g, " ")
    .replace(/:\s*,\s*/g, ": ")
    .replace(/\s+([,.)])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/^[,;]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    // Espaces insécables du français : « 5 000 », « 48 h », « 10 % », « : », « » ».
    .replace(/(\d) (?=\d{3}\b)/g, "$1\u00A0")
    .replace(/(\d) (?=(?:%|\$|h\b|jours?\b|mois\b|ans?\b|heures?\b|minutes\b|CDF\b|USD\b|points?\b|ShopPoints\b))/g, "$1\u00A0")
    .replace(/ ([:;?!»])/g, "\u00A0$1")
    .replace(/« /g, "«\u00A0");
}

const MARKER = /\[À [^\]]*\]/;

/**
 * Ligne à ne pas publier : vide, ou réduite à son intitulé (« Google Play : »)
 * parce qu'on vient d'en retirer un marqueur.
 */
function hollow(raw, line) {
  const bare = line.replace(/^(•|\d+\.)\s*/, "").trim();
  return !bare || (MARKER.test(raw) && /:$/.test(bare));
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => clean(cell));
}

function tableLines(rows) {
  const [head, , ...body] = rows.map(splitRow);
  const out = [];
  for (const cells of body) {
    if (!cells[0] || cells.slice(1).every((c) => !c)) continue;
    // « | intitulé | valeur… » : 2 colonnes = valeur seule, sinon « en-tête : valeur ».
    const parts =
      cells.length === 2
        ? [cells[1]]
        : cells
            .slice(1)
            .map((cell, i) => (cell ? `${head[i + 1]}\u00A0: ${cell}` : null))
            .filter(Boolean);
    out.push(`| ${[cells[0], ...parts].join(" | ")}`);
  }
  return out;
}

function parse(markdown, file) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let version = null;
  let updatedAt = null;
  const intro = [];
  const sections = [];
  let current = null;
  let para = [];
  let table = [];

  const target = () => (current ? current.body : intro);
  const flushPara = () => {
    if (para.length) {
      const raw = para.join(" ");
      const text = clean(raw);
      if (!hollow(raw, text)) target().push(text);
      para = [];
    }
  };
  const flushTable = () => {
    if (table.length) {
      target().push(...tableLines(table));
      table = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\|/.test(line.trim())) {
      flushPara();
      table.push(line);
      continue;
    }
    flushTable();
    if (/^# /.test(line) || /^---+$/.test(line.trim())) {
      flushPara();
      continue;
    }
    if (/^Version\s/.test(line) || /^Dernière mise à jour/.test(line)) {
      flushPara();
      version = /Version\s+([\w.]+)/.exec(line)?.[1] ?? version;
      const date = /Dernière mise à jour\s*:\s*(.+)$/.exec(line)?.[1];
      if (date) updatedAt = isoDate(date);
      continue;
    }
    if (/^>/.test(line)) {
      flushPara();
      continue;
    }
    const h2 = /^## (.+)$/.exec(line);
    if (h2) {
      flushPara();
      current = { title: clean(h2[1]), body: [] };
      sections.push(current);
      continue;
    }
    const h3 = /^### (.+)$/.exec(line);
    if (h3) {
      flushPara();
      target().push(`# ${clean(h3[1])}`);
      continue;
    }
    const item = /^\s*(?:[-*]|(\d+)\.)\s+(.+)$/.exec(line);
    if (item) {
      flushPara();
      const text = clean(item[2]);
      const prefixed = item[1] ? `${item[1]}. ${text}` : `• ${text}`;
      if (!hollow(item[2], prefixed)) target().push(prefixed);
      continue;
    }
    if (!line.trim()) {
      flushPara();
      continue;
    }
    para.push(line);
  }
  flushPara();
  flushTable();

  if (!version || !updatedAt) {
    throw new Error(`${file} : ligne « Version … · Dernière mise à jour : … » manquante`);
  }
  for (const s of sections) {
    if (!s.body.length) throw new Error(`${file} : section vide « ${s.title} »`);
    for (const l of s.body) {
      if (/\[À |\*\*|\]\(/.test(l)) throw new Error(`${file} : marqueur restant « ${l} »`);
    }
  }
  return { version, updatedAt, intro: intro.join(" "), sections };
}

const docs = {};
for (const def of DOCS) {
  const path = join(docsDir, def.file);
  const parsed = parse(readFileSync(path, "utf8"), def.file);
  const sections = def.pick
    ? parsed.sections
        .filter((s) => s.title.startsWith(def.pick))
        .map((s) => ({ ...s, title: s.title.slice(def.pick.length) }))
    : parsed.sections;
  if (!sections.length) throw new Error(`${def.slug} : aucune section`);
  docs[def.slug] = {
    slug: def.slug,
    title: def.title,
    label: def.label,
    intro: def.intro ?? parsed.intro,
    version: parsed.version,
    updatedAt: parsed.updatedAt,
    sections,
  };
}

const slugs = DOCS.map((d) => d.slug);
const source = `/**
 * Textes légaux et d'aide publiés dans l'app, sur le site et par /api/legal.
 * Généré par scripts/build-legal-content.mjs (dépôt de l'app) à partir de
 * docs/*.md — ne pas modifier à la main : corriger le .md puis relancer.
 *
 * Lignes de « body » : « # … » = sous-titre, « • … » = puce,
 * « | intitulé | valeur | … » = rangée de tableau, sinon paragraphe.
 */

export const LEGAL_SLUGS = ${JSON.stringify(slugs)} as const;

export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export type LegalSection = { title: string; body: string[] };

export type LegalDoc = {
  slug: LegalSlug;
  title: string;
  /** Libellé court pour les menus. */
  label: string;
  intro: string;
  version: string;
  /** AAAA-MM-JJ */
  updatedAt: string;
  sections: LegalSection[];
};

/** Aide (lecture pratique) puis documents contractuels. */
export const HELP_SLUGS: LegalSlug[] = ["aide", "lexique", "shiprewards"];
export const POLICY_SLUGS: LegalSlug[] = [
  "cgu",
  "utilisation",
  "confidentialite",
  "vendeur",
  "mentions-legales",
];

export function isLegalSlug(value: unknown): value is LegalSlug {
  return (LEGAL_SLUGS as readonly unknown[]).includes(value);
}

const MONTHS = ${JSON.stringify(MONTHS)};

/** « 2026-12-12 » → « 12 décembre 2026 ». */
export function formatLegalDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return \`\${d} \${MONTHS[m - 1]} \${y}\`;
}

export const LEGAL_DOCS: Record<LegalSlug, LegalDoc> = ${JSON.stringify(docs, null, 2)};
`;

/** [dossier src du dépôt, fichier écrit] — le site est facultatif. */
const outputs = [
  [join(root, "src"), join(root, "src", "legal-content.ts")],
  [
    join(root, "..", "shop", "src"),
    join(root, "..", "shop", "src", "lib", "legal", "content.ts"),
  ],
];
if (process.argv.includes("--dry")) {
  // Aperçu sans rien écrire : node scripts/build-legal-content.mjs --dry
  process.stdout.write(JSON.stringify(docs, null, 2));
  process.exit(0);
}
for (const [repoSrc, out] of outputs) {
  if (!existsSync(repoSrc)) {
    console.log(`ignoré (dépôt absent) : ${out}`);
    continue;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, source, "utf8");
  console.log(`écrit : ${out}`);
}
for (const [slug, doc] of Object.entries(docs)) {
  console.log(
    `  ${slug.padEnd(17)} v${doc.version} ${doc.updatedAt} · ${doc.sections.length} sections`,
  );
}
