import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Mur « Pour toi » : l'avatar du rail de droite lance uniquement les stories
 * de sa boutique. Test sur le vrai backend (localhost:3000) — il faut au moins
 * une story active sur une boutique du fil.
 */
const expoWeb = process.env.EXPO_WEB_URL ?? "http://localhost:8081";
const shots = process.env.STORY_SHOTS_DIR;
/** Article de « Dorcas Casual », boutique qui a 2 stories de test. */
const PINNED_PRODUCT =
  process.env.STORY_PINNED_PRODUCT ?? "seedshop_product_0005_1";

test.use({ viewport: { width: 412, height: 860 } });

async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}

/** Avatar du rail de droite (44 px) visible à l'écran, avec une story. */
async function visibleRailStoryAvatar(page: Page): Promise<Locator | null> {
  const avatars = page.getByLabel(/^Voir les stories de /);
  const count = await avatars.count();
  for (let i = 0; i < count; i += 1) {
    const el = avatars.nth(i);
    const box = await el.boundingBox();
    if (!box) continue;
    const onScreen = box.y >= 0 && box.y + box.height <= 860;
    const rightRail = box.x > 412 / 2 && box.width >= 40;
    if (onScreen && rightRail) return el;
  }
  return null;
}

test("Pour toi : avatar de droite → stories de cette boutique seulement", async ({
  page,
}) => {
  const storyCalls: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/stories")) storyCalls.push(req.url());
  });

  // « Pour toi » est mélangé à chaque ouverture : on garde le vrai fil mais
  // on place en tête un article d'une boutique qui a des stories de test.
  // Les appels /api/stories restent réels.
  await page.route(/localhost:3000\/api\/products\?/, async (route) => {
    const url = route.request().url();
    const response = await route.fetch();
    if (!url.includes("status=ACTIVE") || /cursor=[^&]/.test(url)) {
      return route.fulfill({ response });
    }
    const feed = (await response.json()) as { products: { id: string }[] };
    const pinned = await page.request
      .get(`http://localhost:3000/api/products/${PINNED_PRODUCT}`)
      .then((r) => r.json() as Promise<{ product: { id: string } }>);
    feed.products = [
      pinned.product,
      ...feed.products.filter((row) => row.id !== PINNED_PRODUCT),
    ];
    return route.fulfill({ response, json: feed });
  });

  await page.goto(expoWeb, { waitUntil: "domcontentloaded" });
  await page.getByText("Pour toi", { exact: true }).first().click();

  // Le fil peut s'ouvrir sur la carte « Challenges du moment » (position
  // variable à chaque ouverture / refresh) ou sur un produit, et peut
  // continuer par une boutique sans story : on fait défiler. Molette au-dessus
  // du fil, pas les flèches : sur le web le clavier ne fait pas défiler la
  // liste du fil (seule la page entière réagit).
  let avatar: Locator | null = null;
  for (let step = 0; step < 8 && !avatar; step += 1) {
    await page.waitForTimeout(step === 0 ? 6000 : 1800);
    avatar = await visibleRailStoryAvatar(page);
    if (!avatar) {
      await page.mouse.move(206, 430);
      await page.mouse.wheel(0, 860);
    }
  }
  await shot(page, "1-feed-avatar-story");
  expect(avatar, "aucun avatar à story visible sur le rail").not.toBeNull();

  const label = (await avatar!.getAttribute("aria-label")) ?? "";
  const shopName = label.replace(/^Voir les stories de /, "").trim();
  console.log(`Boutique cliquée : ${shopName}`);

  // Le bouton + / avion reste accroché à l'avatar.
  const follow = page.getByLabel(
    new RegExp(`^(Suivre|Écrire à) ${shopName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  );
  await expect(follow.first()).toBeAttached();

  await avatar!.click();

  // Avertissement de lecture auto (première ouverture seulement).
  const notice = page.getByText("J’ai compris, lancer");
  if (
    await notice
      .waitFor({ state: "visible", timeout: 5000 })
      .then(() => true)
      .catch(() => false)
  ) {
    await shot(page, "2a-notice");
    await notice.click();
  }

  // En-tête du lecteur = la boutique cliquée.
  const viewerTitle = page.getByText(shopName, { exact: true }).last();
  await expect(viewerTitle).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/^Story|^il y a|^à l’instant/).first()).toBeVisible();
  await shot(page, "2-viewer-open");

  // Toutes les stories lues appartiennent à cette boutique.
  const seen = new Set<string>();
  for (let i = 0; i < 3; i += 1) {
    const caption = await page
      .getByText(/^TEST story /)
      .last()
      .textContent({ timeout: 8000 });
    if (caption) seen.add(caption.trim());
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(500);
  }
  console.log(`Stories vues : ${[...seen].join(" | ")}`);
  expect(seen.size).toBeGreaterThan(0);
  for (const caption of seen) {
    expect(caption.startsWith(`TEST story ${shopName} #`)).toBe(true);
  }
  // Barre « 1/2 » : le compteur n'inclut que les stories de la boutique.
  await expect(page.getByText(/· \d+\/2$/).first()).toBeVisible();

  const shopCall = storyCalls.find((url) => url.includes("shopId="));
  expect(shopCall, "pas d'appel /api/stories?shopId=").toBeTruthy();
  console.log(`Appel API : ${decodeURIComponent(shopCall!)}`);

  await page.getByLabel("Fermer les stories").click();
  await expect(page.getByLabel("Fermer les stories")).toHaveCount(0);
  await shot(page, "3-viewer-closed");
});
