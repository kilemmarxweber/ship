/**
 * GÉNÉRÉ par `node scripts/models-sync.mjs` — ne pas modifier à la main.
 * Ajouter des photos dans assets/models/<id>.jpg puis relancer le script.
 */
import facesJson from "../assets/models/faces.json";
import {
    buildLibrary,
    type FaceZones,
    type LibraryModel,
    type ModelSource,
} from "@/src/model-library";

const ASSETS: Record<string, ModelSource> = {
  "adulte-homme-medium-half": require("../assets/mannequins/v3-homme-blanc-face.jpg"),
  "jeune-femme-clair-half": require("../assets/mannequins/v3-femme-tee-studio.jpg"),
  "jeune-homme-clair-half": require("../assets/mannequins/v3-homme-blanc-studio.jpg"),
};

const RATIOS: Record<string, number> = {
  "adulte-homme-medium-half": 0.75,
  "jeune-femme-clair-half": 0.75,
  "jeune-homme-clair-half": 0.75,
};

const FACES = facesJson as unknown as Record<string, FaceZones>;

export const MODEL_LIBRARY: LibraryModel[] = buildLibrary(
  ASSETS,
  Object.fromEntries(
    Object.keys(ASSETS).map((id) => [
      id,
      { ratio: RATIOS[id], faceZones: FACES[id] },
    ]),
  ),
);
