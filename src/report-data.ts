import { api, ApiError } from "@/src/api";

/**
 * Rapport d'une période ou d'un seul jour (`reportQuery`). Un serveur pas
 * encore à jour ignore le jour et répond sur 30 jours : on le dit, au lieu
 * d'afficher un faux rapport du jour.
 */
export async function loadReport<T>(path: string, query: string) {
  const report = await api<T & { period?: string }>(`${path}?${query}`);
  if (query.startsWith("period=day") && report.period !== "day") {
    throw new ApiError(400, "Le rapport par jour n’est pas encore disponible sur le serveur. Choisis une autre période.");
  }
  if (query.startsWith("period=range") && report.period !== "range") {
    throw new ApiError(400, "La période libre n’est pas encore disponible sur le serveur. Choisis une autre période.");
  }
  return report;
}
