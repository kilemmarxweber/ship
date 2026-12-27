/**
 * Retour par geste : glisser depuis le bord gauche fait ce que fait la flèche.
 * API simulée, aucun compte. Lancer l'app web puis :
 *   npx playwright test retour-par-geste
 */
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 400, height: 820 }, hasTouch: true, isMobile: true, locale: "fr-FR" });
test.setTimeout(120_000);

type Point = [x: number, y: number];
type Drag = { steps?: number; wait?: number; hold?: number };

/** Doigt posé en `from`, levé en `to` : vrais événements tactiles du navigateur. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    });
  const drag = async (from: Point, to: Point, { steps = 8, wait = 14, hold = 0 }: Drag = {}) => {
    await touch("touchStart", ...from);
    for (let i = 1; i <= steps; i++) {
      const part = i / steps;
      await touch(
        "touchMove",
        from[0] + (to[0] - from[0]) * part,
        from[1] + (to[1] - from[1]) * part,
      );
      await page.waitForTimeout(wait);
    }
    await page.waitForTimeout(hold);
    await touch("touchEnd");
    await page.waitForTimeout(600);
  };
  return { drag, swipe: (y = 470) => drag([6, y], [190, y + 4]) };
}

async function open(page: Page, path: string) {
  await page.route(/localhost:3000\/api\//, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ products: [], nextCursor: null, challenges: [], lives: [], templates: [] }),
    }),
  );
  await page.goto(path, { waitUntil: "domcontentloaded" });
}

const path = (page: Page) => new URL(page.url()).pathname;
/** Les écrans empilés restent dans la page : on veut celui qui se voit. */
const shown = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).last();

test("un geste = un écran, comme la flèche", async ({ page }) => {
  await open(page, "/legal");
  const { swipe } = await finger(page);
  for (const goBack of [
    () => swipe(),
    () => page.getByLabel("Retour", { exact: true }).filter({ visible: true }).last().click(),
  ]) {
    await shown(page, /Conditions générales/).click();
    await expect.poll(() => path(page)).toBe("/legal/cgu");
    await page.waitForTimeout(600);
    await goBack();
    await expect.poll(() => path(page)).toBe("/legal");
    await page.waitForTimeout(600);
  }
  // Lien direct : pas d'écran avant, donc l'accueil ; et là, le geste ne quitte rien.
  await swipe();
  await expect.poll(() => path(page)).toBe("/");
  await swipe();
  expect(path(page)).toBe("/");
});

test("mouvements qui ne sont pas un retour", async ({ page }) => {
  await open(page, "/legal");
  const { drag } = await finger(page);
  await shown(page, /Conditions générales/).click();
  await expect.poll(() => path(page)).toBe("/legal/cgu");
  await page.waitForTimeout(600);
  await drag([6, 430], [46, 432], { wait: 40, hold: 200 }); // trop court
  await drag([160, 430], [350, 432]); // parti du milieu
  await drag([10, 600], [16, 300]); // défilement
  expect(path(page)).toBe("/legal/cgu");
  await drag([6, 430], [78, 431], { steps: 3, wait: 0 }); // court mais vif (peu d'étapes : un PC chargé les ralentit)
  await expect.poll(() => path(page)).toBe("/legal");
});

test("fenêtre : l'étape d'abord, puis la fenêtre, l'écran reste", async ({ page }) => {
  await open(page, "/profile");
  const { swipe } = await finger(page);
  const forgot = shown(page, /Mot de passe oublié \?/);
  await expect(forgot).toBeVisible({ timeout: 60_000 });
  await forgot.click();
  await expect(shown(page, /Retour à la connexion/)).toBeVisible();
  await swipe(400);
  await expect(shown(page, /Se connecter/)).toBeVisible();
  await swipe(400);
  await expect(page.getByText(/Se connecter/).filter({ visible: true })).toHaveCount(0);
});

test("inscription commencée : la question avant de fermer", async ({ page }) => {
  await open(page, "/profile");
  const { swipe } = await finger(page);
  await shown(page, /Créer un compte/).click({ timeout: 60_000 });
  const name = page.locator("input").filter({ visible: true }).first();
  await name.fill("Essai");
  await name.blur();
  await swipe(400);
  await expect(shown(page, /Quitter|Fermer sans/)).toBeVisible();
  await shown(page, "Rester").click();
  await expect(name).toHaveValue("Essai");
});
