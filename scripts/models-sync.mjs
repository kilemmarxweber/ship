#!/usr/bin/env node
/**
 * Bibliothèque de modèles — outil de synchronisation.
 * Plan : docs/PLAN-ESSAYAGE-IA-TRANCHES-AGE.md (§3).
 *
 *   node scripts/models-sync.mjs --prompts
 *       → assets/models/PROMPTS.md : un prompt par case de la grille
 *         (tranche × genre × teint × pose) + le nom de fichier attendu.
 *
 *   node scripts/models-sync.mjs
 *       → scanne assets/models/<id>.jpg|png|webp (+ aliases.json),
 *         calcule les zones du visage (MediaPipe Face Landmarker dans
 *         Chrome headless via Playwright) pour les photos pas encore
 *         annotées, puis régénère src/model-library-assets.ts.
 *
 *   Options : --reannotate (recalcule toutes les zones) · --no-faces
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODELS_DIR = path.join(ROOT, "assets", "models");
const FACES_JSON = path.join(MODELS_DIR, "faces.json");
const ALIASES_JSON = path.join(MODELS_DIR, "aliases.json");
const OUT_TS = path.join(ROOT, "src", "model-library-assets.ts");
const args = new Set(process.argv.slice(2));

/** Charge src/model-library.ts (sans dépendances) via le compilateur TS. */
function loadLibraryModule() {
  const ts = require("typescript");
  const src = fs.readFileSync(path.join(ROOT, "src", "model-library.ts"), "utf8");
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", js)(mod, mod.exports, require);
  return mod.exports;
}

function writePrompts(lib) {
  const slots = lib.buildLibrary({});
  const lines = [
    "# Prompts — bibliothèque de modèles synthétiques",
    "",
    "Générer chaque image en **3:4 vertical** (ex. 900×1200), puis l'enregistrer",
    "dans `assets/models/` sous le **nom de fichier indiqué** (jpg, png ou webp).",
    "Ensuite : `node scripts/models-sync.mjs`.",
    "",
    "Règles : personnes fictives uniquement · enfants en tenue sobre · pose de face ·",
    "fond gris clair uni · portraits `face` **sans maquillage** (le maquillage est",
    "appliqué par l'app).",
    "",
    `Total : ${slots.length} images.`,
    "",
  ];
  let band = "";
  for (const s of slots) {
    if (s.age !== band) {
      band = s.age;
      const b = lib.AGE_BANDS.find((x) => x.id === band);
      lines.push(`## ${b.label} (${b.range})`, "");
    }
    lines.push(`### \`${s.id}.jpg\``, "", "```", lib.buildModelPrompt(s), "```", "");
  }
  fs.mkdirSync(MODELS_DIR, { recursive: true });
  fs.writeFileSync(path.join(MODELS_DIR, "PROMPTS.md"), lines.join("\n"), "utf8");
  console.log(`✔ ${slots.length} prompts → assets/models/PROMPTS.md`);
}

/** Dimensions JPEG / PNG / WebP sans dépendance. */
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.slice(1, 4).toString() === "PNG") {
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }
  if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") {
    const kind = b.slice(12, 16).toString();
    if (kind === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (kind === "VP8L") {
      const bits = b.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  let i = 2; // JPEG : chercher un marqueur SOFn
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error(`format d'image inconnu : ${file}`);
}

function collectImages(lib) {
  const validIds = new Set(lib.buildLibrary({}).map((m) => m.id));
  const found = new Map(); // id → chemin relatif depuis src/
  if (fs.existsSync(MODELS_DIR)) {
    for (const name of fs.readdirSync(MODELS_DIR)) {
      const m = /^(.+)\.(jpe?g|png|webp)$/i.exec(name);
      if (!m) continue;
      if (!validIds.has(m[1])) {
        console.warn(`⚠ ignoré (nom hors grille) : ${name}`);
        continue;
      }
      found.set(m[1], path.join(MODELS_DIR, name));
    }
  }
  // aliases.json : { "<id>": "../assets/mannequins/x.jpg" } (photos provisoires)
  if (fs.existsSync(ALIASES_JSON)) {
    const aliases = JSON.parse(fs.readFileSync(ALIASES_JSON, "utf8"));
    for (const [id, rel] of Object.entries(aliases)) {
      if (id.startsWith("_")) continue;
      if (found.has(id)) continue; // la vraie photo générée remplace l'alias
      if (!validIds.has(id)) { console.warn(`⚠ alias hors grille : ${id}`); continue; }
      const abs = path.resolve(MODELS_DIR, rel);
      if (!fs.existsSync(abs)) { console.warn(`⚠ alias introuvable : ${rel}`); continue; }
      found.set(id, abs);
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Zones du visage (MediaPipe Face Landmarker, 478 points)
// ---------------------------------------------------------------------------
const LIPS_OUTER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LIPS_INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const LEFT_UPPER_LID = [33, 246, 161, 160, 159, 158, 157, 173, 133];
const RIGHT_UPPER_LID = [263, 466, 388, 387, 386, 385, 384, 398, 362];
const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

const r4 = (n) => Math.round(n * 10000) / 10000;

function zonesFromLandmarks(lm) {
  const P = (i) => [lm[i].x, lm[i].y];
  const poly = (ids) => ids.map((i) => P(i).map(r4));
  // Paupière : bord de l'œil + même courbe remontée vers le sourcil.
  const lid = (ids, browId, lowerId, upperId) => {
    const up = lm[browId].y - (lm[lowerId].y + lm[upperId].y) / 2; // < 0
    const lower = ids.map((i) => P(i));
    const raised = ids
      .map((i, k) => {
        const t = Math.sin((Math.PI * k) / (ids.length - 1)); // 0 aux coins
        return [lm[i].x, lm[i].y + up * (0.25 + 0.4 * t)];
      })
      .reverse();
    return [...lower, ...raised].map((p) => p.map(r4));
  };
  const faceWidth = Math.abs(lm[454].x - lm[234].x); // en largeur image
  const cheek = (i) => ({ x: r4(lm[i].x), y: r4(lm[i].y), r: r4(faceWidth * 0.14) });
  return {
    lipsOuter: poly(LIPS_OUTER),
    lipsInner: poly(LIPS_INNER),
    leftLid: lid(LEFT_UPPER_LID, 105, 145, 159),
    rightLid: lid(RIGHT_UPPER_LID, 334, 374, 386),
    leftCheek: cheek(50),
    rightCheek: cheek(280),
    faceOval: poly(FACE_OVAL),
  };
}

async function annotateFaces(entries) {
  let chromium;
  try {
    ({ chromium } = require("@playwright/test"));
  } catch {
    console.warn("⚠ @playwright/test absent : zones du visage non calculées.");
    return {};
  }
  const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
  const page = await browser.newPage();
  await page.goto("about:blank");
  await page.evaluate(async () => {
    const v = "0.10.21";
    const vision = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(
      `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/wasm`,
    );
    window.__lm = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      },
      runningMode: "IMAGE",
      numFaces: 2,
    });
  });
  const out = {};
  for (const [id, file] of entries) {
    const mime = /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg";
    const dataUrl = `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
    const res = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const r = window.__lm.detect(img);
      return { faces: r.faceLandmarks.length, lm: r.faceLandmarks[0] ?? null };
    }, dataUrl);
    if (res.faces !== 1 || !res.lm) {
      console.warn(`⚠ ${id} : ${res.faces} visage(s) détecté(s) — pas de zones (contrôle qualité §4.5)`);
      continue;
    }
    out[id] = zonesFromLandmarks(res.lm);
    console.log(`✔ zones visage : ${id}`);
  }
  await browser.close();
  return out;
}

function writeRegistry(found, faces) {
  const ids = [...found.keys()].sort();
  const srcDir = path.join(ROOT, "src");
  const rel = (abs) => path.relative(srcDir, abs).split(path.sep).join("/");
  const body = [
    "/**",
    " * GÉNÉRÉ par `node scripts/models-sync.mjs` — ne pas modifier à la main.",
    " * Ajouter des photos dans assets/models/<id>.jpg puis relancer le script.",
    " */",
    'import facesJson from "../assets/models/faces.json";',
    "import {",
    "    buildLibrary,",
    "    type FaceZones,",
    "    type LibraryModel,",
    "    type ModelSource,",
    '} from "@/src/model-library";',
    "",
    "const ASSETS: Record<string, ModelSource> = {",
    ...ids.map((id) => `  "${id}": require("${rel(found.get(id))}"),`),
    "};",
    "",
    "const RATIOS: Record<string, number> = {",
    ...ids.map((id) => {
      const { w, h } = imageSize(found.get(id));
      return `  "${id}": ${r4(w / h)},`;
    }),
    "};",
    "",
    "const FACES = facesJson as unknown as Record<string, FaceZones>;",
    "",
    "export const MODEL_LIBRARY: LibraryModel[] = buildLibrary(",
    "  ASSETS,",
    "  Object.fromEntries(",
    "    Object.keys(ASSETS).map((id) => [",
    "      id,",
    "      { ratio: RATIOS[id], faceZones: FACES[id] },",
    "    ]),",
    "  ),",
    ");",
    "",
  ].join("\n");
  fs.writeFileSync(OUT_TS, body, "utf8");
  const withFaces = ids.filter((id) => faces[id]).length;
  console.log(`✔ ${ids.length} photo(s) dont ${withFaces} avec zones visage → src/model-library-assets.ts`);
}

async function main() {
  const lib = loadLibraryModule();
  if (args.has("--prompts")) {
    writePrompts(lib);
    return;
  }
  const found = collectImages(lib);
  const faces = fs.existsSync(FACES_JSON) ? JSON.parse(fs.readFileSync(FACES_JSON, "utf8")) : {};
  for (const id of Object.keys(faces)) if (!found.has(id)) delete faces[id];
  if (!args.has("--no-faces")) {
    // Visages à annoter : portraits + bustes (le maquillage marche aussi en buste).
    const todo = [...found].filter(
      ([id]) => !/-full$/.test(id) && (args.has("--reannotate") || !faces[id]),
    );
    if (todo.length) Object.assign(faces, await annotateFaces(todo));
  }
  fs.mkdirSync(MODELS_DIR, { recursive: true });
  fs.writeFileSync(FACES_JSON, JSON.stringify(faces, null, 1) + "\n", "utf8");
  writeRegistry(found, faces);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
