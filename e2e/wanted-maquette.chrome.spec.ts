import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const expoWeb = process.env.EXPO_WEB_URL ?? "http://localhost:8081";
const assetsDir = path.join(process.cwd(), "assets", "images", "maquette");

test.describe("Maquette Je cherche", () => {
  test("assets Wanted présents", () => {
    for (const name of ["wanted-headphones.png", "wanted-airpods.png"]) {
      const file = path.join(assetsDir, name);
      expect(fs.existsSync(file), name).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(800);
    }
  });

  test("Expo web Accueil expose onglet Je cherche si dispo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const ok = await page
      .goto(expoWeb, { waitUntil: "domcontentloaded", timeout: 12_000 })
      .then((r) => Boolean(r && (r.ok() || r.status() === 304)))
      .catch(() => false);
    test.skip(!ok, "Expo web non joignable");

    await expect(page.getByText("Je cherche").first()).toBeVisible({
      timeout: 45_000,
    });
    await page.getByText("Je cherche").first().click();
    await expect(page.getByText(/Tu ne trouves pas/).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("Publier un besoin").first()).toBeVisible();
    await expect(page.getByText("Mes demandes").first()).toBeVisible();
    await expect(page.getByText("Offres reçues").first()).toBeVisible();
    await expect(page.getByText("Les articles les plus recherchés")).toBeVisible();
    await expect(page.getByRole("button", { name: "Populaires" })).toBeVisible();
    await page.getByRole("button", { name: "Récentes" }).click();
    await expect(page.getByRole("button", { name: "Vêtements" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mode", exact: true })).toHaveCount(0);
  });

  test("parcours guidé et comparaison sont présents dans le code livré", () => {
    const publish = fs.readFileSync(
      path.join(process.cwd(), "components", "publish", "WantedFlow.tsx"),
      "utf8",
    );
    const detail = fs.readFileSync(
      path.join(
        process.cwd(),
        "components",
        "wanted",
        "WantedDetailScreen.tsx",
      ),
      "utf8",
    );
    const home = fs.readFileSync(
      path.join(process.cwd(), "components", "wanted", "WantedHomePane.tsx"),
      "utf8",
    );

    expect(publish).toContain('["Besoin", "Budget", "Lieu"]');
    expect(publish).toContain("Publier la demande");
    expect(detail).toContain('["PRICE", "Prix"]');
    expect(detail).toContain("Discuter avec le vendeur");
    const market = fs.readFileSync(
      path.join(process.cwd(), "components", "wanted", "WantedMarket.tsx"),
      "utf8",
    );
    expect(detail).toContain("J’ai ça");
    // Le client ne voit jamais la commission de Kuetu Shop.
    expect(detail).not.toMatch(/commission/i);
    expect(home).toContain("useWantedMarket");
    expect(market).toContain("Les articles les plus recherchés");
    // Demandes publiées et personnes intéressées restent deux nombres.
    expect(market).toContain("item.requestCount");
    expect(market).toContain("item.interestCount");
  });
});
