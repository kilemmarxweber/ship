/** Véhicule et charge d'un livreur, comme côté serveur. */
export const VEHICLE_TYPES = ["PIETON", "VELO", "MOTO", "VOITURE", "CAMIONNETTE", "CAMION"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const VEHICLE_LABEL: Record<VehicleType, string> = {
  PIETON: "À pied",
  VELO: "Vélo",
  MOTO: "Moto",
  VOITURE: "Voiture",
  CAMIONNETTE: "Camionnette",
  CAMION: "Camion",
};

/** 40 t, comme côté serveur. */
export const MAX_WEIGHT_GRAMS = 40_000_000;

/** « Moto, Voiture » ; null s'il n'y en a aucun. */
export const vehicleText = (types: readonly VehicleType[]) =>
  types.map((type) => VEHICLE_LABEL[type]).filter(Boolean).join(", ") || null;
