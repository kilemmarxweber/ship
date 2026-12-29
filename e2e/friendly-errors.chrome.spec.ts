import { expect, test, type Page } from "@playwright/test";

/**
 * Aucun message système (fetch, TypeError, HTML, code HTTP…) ne doit
 * apparaître à l'écran quand l'API échoue : seulement des phrases claires.
 */
const expoWeb = process.env.EXPO_WEB_URL ?? "http://localhost:8081";
const API = /localhost:3000\/api\/|klambocore\.com\/api\//;

const TECHNICAL =
  /Network request failed|Failed to fetch|fetch failed|TypeError|SyntaxError|Unexpected token|JSON Parse|undefined is not|Cannot read propert|Internal Server Error|Bad Gateway|Service Unavailable|<!DOCTYPE|<html|\[object Object\]|status code \d{3}|ECONNREFUSED|ERR_[A-Z_]+/i;

const FRIENDLY =
  /hors connexion|Impossible de joindre Kwetu Shop|en maintenance|problème temporaire|pas pu être chargées|Oups|Réessayer|You are offline|Está sem ligação/i;

async function visibleText(page: Page) {
  return page.evaluate(() => document.body.innerText);
}

async function checkNoTechnical(page: Page, label: string) {
  // Laisse le temps aux requêtes (retry React Query = 1) d'échouer.
  await page.waitForTimeout(8_000);
  const text = await visibleText(page);
  const technical = text.match(TECHNICAL);
  const friendly = text.match(FRIENDLY);
  console.log(
    `[${label}] technique: ${technical ? `« ${technical[0]} »` : "aucun"} · message clair: ${friendly ? `« ${friendly[0]} »` : "aucun affiché"}`,
  );
  expect(technical, `message système visible (${label})`).toBeNull();
}

test.describe("Messages d'erreur lisibles (Chrome, Expo web 8081)", () => {
  test("API coupée (connexion refusée)", async ({ page }) => {
    await page.route(API, (route) => route.abort("connectionrefused"));
    await page.goto(expoWeb, { waitUntil: "domcontentloaded" });
    await checkNoTechnical(page, "API coupée");
  });

  test("API renvoie une page HTML 503 (maintenance / proxy)", async ({
    page,
  }) => {
    await page.route(API, (route) =>
      route.fulfill({
        status: 503,
        contentType: "text/html",
        body: "<!DOCTYPE html><html><body><h1>503 Service Unavailable</h1></body></html>",
      }),
    );
    await page.goto(expoWeb, { waitUntil: "domcontentloaded" });
    await checkNoTechnical(page, "HTML 503");
  });

  test("API renvoie 500 avec erreur Prisma", async ({ page }) => {
    await page.route(API, (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          error: "Invalid `prisma.product.findMany()` invocation: TypeError",
        }),
      }),
    );
    await page.goto(expoWeb, { waitUntil: "domcontentloaded" });
    await checkNoTechnical(page, "500 Prisma");
  });

  test("Téléphone hors ligne après chargement", async ({ page, context }) => {
    await page.route(API, (route) => route.abort("internetdisconnected"));
    await page.goto(expoWeb, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(4_000);
    await context.setOffline(true);
    await checkNoTechnical(page, "hors ligne");
    await context.setOffline(false);
  });
});
