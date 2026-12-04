#!/usr/bin/env node
/**
 * Tests Smart Match + maquillage (fonctions pures).
 * Run : node scripts/model-library.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ts = require("typescript");

function load(rel) {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", js)(mod, mod.exports, require);
  return mod.exports;
}

const L = load("src/model-library.ts");
const M = load("src/makeup.ts");
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✔ ${name}`);
}

// Bibliothèque complète simulée : toutes les cases ont une photo.
const FULL = L.buildLibrary(
  Object.fromEntries(L.buildLibrary({}).map((m, i) => [m.id, i + 1])),
);

test("grille : 7 tranches, bébé neutre, 117 cases", () => {
  assert.equal(FULL.length, 117);
  assert.ok(FULL.filter((m) => m.age === "bebe").every((m) => m.gender === "neutre"));
  assert.ok(FULL.some((m) => m.id === "senior-femme-fonce-full"));
});

test("analyse : t-shirt adulte → mode / haut", () => {
  const p = L.analyzeProduct({ title: "T-shirt Oversize noir", category: "Mode", sizes: ["M", "L"] });
  assert.equal(p.family, "mode");
  assert.equal(p.modeItem, "haut");
  assert.equal(p.darkItem, true);
  assert.ok(!p.ageHints.includes("enfant"));
});

test("analyse : body bébé 6 mois → tranche bébé", () => {
  const p = L.analyzeProduct({ title: "Body coton bébé 6 mois", category: "mode" });
  assert.deepEqual(p.ageHints, ["bebe"]);
});

test("analyse : rouge à lèvres bordeaux → beauté / lèvres", () => {
  const p = L.analyzeProduct({ title: "Rouge à lèvres mat bordeaux", category: "Beauté" });
  assert.equal(p.family, "beaute");
  assert.equal(p.beautyItem, "levres");
});

test("Smart Match : 4 modèles de tranches variées par défaut", () => {
  const p = L.analyzeProduct({ title: "T-shirt Oversize", category: "mode" });
  const picks = L.smartMatch(FULL, p, {}, 4);
  assert.equal(picks.length, 4);
  const ages = new Set(picks.map((s) => s.model.age));
  assert.equal(ages.size, 4, `tranches : ${[...ages]}`);
  assert.ok(ages.has("adulte") && ages.has("enfant") && ages.has("senior"));
  const genders = new Set(picks.map((s) => s.model.gender));
  assert.ok(genders.has("femme") && genders.has("homme"), "genres mélangés");
  const tones = new Set(picks.map((s) => s.model.tone));
  assert.ok(tones.size >= 3, "teints variés");
});

test("Smart Match : robe → femmes uniquement, corps entier", () => {
  const p = L.analyzeProduct({ title: "Robe longue wax", category: "mode" });
  const picks = L.smartMatch(FULL, p, {}, 4);
  assert.ok(picks.every((s) => s.model.pose === "full"));
  assert.ok(picks.every((s) => s.model.gender !== "homme"));
});

test("Smart Match : chaussures → pose corps entier (pieds visibles)", () => {
  const p = L.analyzeProduct({ title: "Baskets running", category: "mode" });
  assert.ok(L.smartMatch(FULL, p, {}, 4).every((s) => s.model.pose === "full"));
});

test("Smart Match : produit enfant → 4 enfants", () => {
  const p = L.analyzeProduct({ title: "Ensemble fille 6 ans", category: "mode" });
  const picks = L.smartMatch(FULL, p, {}, 4);
  assert.equal(picks.length, 4);
  assert.ok(picks.every((s) => s.model.age === "enfant"));
});

test("Smart Match : chip Senior → que des seniors", () => {
  const p = L.analyzeProduct({ title: "Chemise lin", category: "mode" });
  const picks = L.smartMatch(FULL, p, { age: "senior" }, 4);
  assert.ok(picks.length > 0 && picks.every((s) => s.model.age === "senior"));
});

test("Smart Match : chip Homme → aucun modèle femme", () => {
  const p = L.analyzeProduct({ title: "Polo", category: "mode" });
  const picks = L.smartMatch(FULL, p, { gender: "homme" }, 4);
  assert.ok(picks.every((s) => s.model.gender !== "femme"));
});

test("Sécurité : jamais de maquillage pour bébé / enfant", () => {
  const p = L.analyzeProduct({ title: "Rouge à lèvres rose", category: "beauté" });
  const picks = L.smartMatch(FULL, p, {}, 10);
  assert.ok(picks.every((s) => !["bebe", "enfant", "ado"].includes(s.model.age)));
  assert.equal(L.smartMatch(FULL, p, { age: "enfant" }, 4).length, 0);
});

test("Ado : soin autorisé, maquillage non", () => {
  const soin = L.analyzeProduct({ title: "Crème hydratante karité", category: "beauté" });
  assert.ok(L.smartMatch(FULL, soin, { age: "ado" }, 4).length > 0);
  const gloss = L.analyzeProduct({ title: "Gloss rose", category: "beauté" });
  assert.equal(L.smartMatch(FULL, gloss, { age: "ado" }, 4).length, 0);
});

test("Bibliothèque vide → aucun match (cases sans photo ignorées)", () => {
  const p = L.analyzeProduct({ title: "T-shirt", category: "mode" });
  assert.equal(L.smartMatch(L.buildLibrary({}), p, {}, 4).length, 0);
});

test("Prompt de génération : âge, teint, pose et fond", () => {
  const prompt = L.buildModelPrompt({ age: "senior", gender: "femme", tone: "fonce", pose: "face" });
  assert.match(prompt, /68 year old senior woman/);
  assert.match(prompt, /deep dark brown skin/);
  assert.match(prompt, /without makeup/);
  const kid = L.buildModelPrompt({ age: "enfant", gender: "homme", tone: "medium", pose: "full" });
  assert.match(kid, /child boy/);
  assert.match(kid, /modest clothing/);
});

test("Teinte : lue dans le titre (pas « rouge » de « rouge à lèvres »)", () => {
  assert.equal(M.shadeFromText("Rouge à lèvres nude")?.id, "nude");
  assert.equal(M.shadeFromText("Rouge à lèvres bordeaux mat")?.id, "bordeaux");
  assert.equal(M.shadeFromText("Rouge à lèvres")?.id, undefined);
  assert.equal(M.shadeFromText("Vernis rouge cerise")?.id, "rouge");
  assert.equal(M.shadeFromText("Gloss or rose")?.id, "rose");
});

test("Couches : le produit est peint sur sa zone, accents du style en plus", () => {
  const shade = { id: "rouge", label: "Rouge", hex: "#B3122E" };
  const glam = M.makeupLayers("levres", shade, "glam");
  assert.deepEqual(glam.map((l) => l.zone), ["cheeks", "lips"]);
  assert.equal(glam.at(-1).hex, "#B3122E");
  const natural = M.makeupLayers("levres", shade, "natural");
  assert.ok(natural[0].opacity < glam.at(-1).opacity, "naturel plus léger que glam");
  assert.equal(M.makeupLayers("parfum", shade, "natural").length, 0);
});

console.log(`\n${passed} tests OK`);
