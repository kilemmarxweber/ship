import type { ConfigContext, ExpoConfig } from "expo/config";

// Pas de @types/node dans ce projet : require typé à la main (lu par Node).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { existsSync } = require("fs") as { existsSync(path: string): boolean };

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const plugins = [...(config.plugins ?? [])];
  const organization = process.env.SENTRY_ORG?.trim();
  const project = process.env.SENTRY_PROJECT?.trim();
  if (organization && project) {
    plugins.push([
      "@sentry/react-native/expo",
      {
        url: "https://sentry.io/",
        organization,
        project,
      },
    ]);
  }
  // Firebase (FCM) : obligatoire pour les push Android app fermée.
  // Fichier téléchargé depuis la console Firebase (app com.kilemmarxweber.ShipShop).
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ??
    (existsSync(`${projectRoot}/google-services.json`)
      ? "./google-services.json"
      : undefined);
  return {
    ...config,
    name: config.name ?? "Kuetu Shop",
    slug: config.slug ?? "ShipShop",
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    plugins,
  };
};
