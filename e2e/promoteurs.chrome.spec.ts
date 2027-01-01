/**
 * Visite des écrans des maquettes « promoteurs » avec les données d'essai.
 * Lit seulement : aucune demande acceptée, aucun partage, aucun achat.
 *
 * 1. shop : npx tsx --env-file=.env scripts/seed-promoteurs.ts
 * 2. site sur :3000 et app web sur :8081
 * 3. npx playwright test promoteurs --headed
 *
 * CAPTURES=<dossier> : où ranger les images (test-results/promoteurs sinon).
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const shopWeb = process.env.SHOP_WEB_URL ?? "http://localhost:3000";
const captures = process.env.CAPTURES ?? path.join("test-results", "promoteurs");
const PASSWORD = "Promoteur-Essai-2027";

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  locale: "fr-FR",
});
test.setTimeout(150_000);

/** Compte d'essai connecté comme dans l'app : jeton du serveur, gardé par le navigateur. */
async function signIn(page: Page, who: "awa" | "grace" | "sarah") {
  const res = await page.request.post(`${shopWeb}/api/auth/sign-in/email`, {
    headers: { origin: new URL(shopWeb).origin },
    data: { email: `${who}.promo@test.local`, password: PASSWORD },
  });
  expect(res.ok(), `connexion de ${who} : lance d'abord le script seed-promoteurs`).toBe(true);
  const token = res.headers()["set-auth-token"];
  await page.addInitScript((value) => localStorage.setItem("shipshop.token", value), token);
}

/** Écran ouvert, texte attendu visible, photos chargées, puis capture. */
async function show(page: Page, name: string, url: string | null, expected: (string | RegExp)[]) {
  if (url) await page.goto(url, { waitUntil: "domcontentloaded" });
  for (const text of expected) {
    await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 });
  }
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  await page.waitForTimeout(1_200);
  await page.screenshot({ path: path.join(captures, `${name}.png`) });
}

test("Promotrice : produits à partager, gains, lives", async ({ page }) => {
  await signIn(page, "awa");
  await show(page, "05-gagne-sans-stock", "/earn", ["Gagne sans stock", "Tailleur pantalon chic"]);
  await page.getByLabel("Partager Tailleur pantalon chic").first().click();
  await show(page, "06-partage", null, [/par vente/, "Ton lien personnel"]);
  await show(page, "08-mes-gains", "/gains", ["Mes gains", /25,35/, /13,95/, "Mes ventes"]);
  await show(page, "07a-vends-en-live", "/earn-live", ["Vends en live", "TEST Maison Grâce"]);
  await show(page, "07b-studio-live", "/creator?shopId=tstpromo_shop_grace", [/TEST Maison Grâce · commission/]);
  await page.goto("/product/tstpromo_product_tailleur", { waitUntil: "domcontentloaded" });
  const earn = page.getByText(/Gagne .+ en partageant/);
  await expect(earn).toBeVisible({ timeout: 60_000 });
  await earn.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await show(page, "05b-fiche-produit", null, [/Gagne .+ en partageant/]);
});

test("Business : ses promoteurs, sa commission, ajout rapide", async ({ page }) => {
  await signIn(page, "grace");
  await show(page, "04a-promoteurs-du-business", "/shops/promoters?shopId=tstpromo_shop_grace", [
    "Awa Ilunga",
    "Junior Kabasele",
    "Naomi Tshala",
    "Patrick Mbala",
  ]);
  await show(page, "04b-commission", "/commission/tstpromo_product_tailleur", [
    "Commission des promoteurs",
    "Enregistrer pour ce produit",
  ]);
  await show(page, "02-nouveau-produit", "/quick-product?shopId=tstpromo_shop_grace", ["Nouveau produit"]);
});

test("Cliente : sa demande et les offres, volet d'achat", async ({ page }) => {
  await signIn(page, "sarah");
  await show(page, "03-besoin-et-offres", "/wanted/tstpromo_wanted_sarah", [
    "Tailleur pantalon pour un mariage",
    "TEST Maison Grâce",
    "TEST Atelier Lumière",
  ]);
  await page.goto("/shop/test-promo-grace", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("TEST Maison Grâce").filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2_500);
  await page.screenshot({ path: path.join(captures, "01a-business.png") });
  // Volet d'achat ouvert depuis Découvrir (la fiche produit, elle, remplit le panier).
  await page.goto("/boutique", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/Rechercher|Chercher/).filter({ visible: true }).first().fill("Tailleur pantalon chic");
  await page.getByLabel("Acheter Tailleur pantalon chic").first().click({ timeout: 60_000 });
  await expect(page.getByLabel("Commander maintenant").first()).toBeVisible({ timeout: 30_000 });
  await show(page, "01b-volet-achat", null, []);
});
