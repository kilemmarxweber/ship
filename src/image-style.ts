import {
    type SlideMotion,
} from "@/src/soundtrack";

export type ImageStyleId =
  | "mode"
  | "beaute"
  | "tech"
  | "aliment"
  | "maison"
  | "sport"
  | "lifestyle"
  | "auto"
  | "neutre";

export type VideoStyleModel = {
  id: string;
  label: string;
  detail: string;
  motions: readonly SlideMotion[];
};

export type StyleRead = {
  style: ImageStyleId;
  label: string;
  detail: string;
  soundMood: string;
  soundQuery: string;
  stillCount: number;
  videoCount: number;
  signature: string;
  modelId: string;
};

/** Modèles d’animation. Ils ne s’appliquent qu’aux photos. */
export const VIDEO_STYLE_MODELS: readonly VideoStyleModel[] = [
  {
    id: "vitrine",
    label: "Vitrine",
    detail: "Zoom avant lent",
    motions: ["zoom-in"],
  },
  {
    id: "defile",
    label: "Défilé",
    detail: "Travelling gauche et droit",
    motions: ["pan-left", "pan-right"],
  },
  {
    id: "gros-plan",
    label: "Gros plan",
    detail: "Zoom avant puis arrière",
    motions: ["zoom-in", "zoom-out"],
  },
  {
    id: "ambiance",
    label: "Ambiance",
    detail: "Zoom arrière, puis montée",
    motions: ["zoom-out", "pan-up"],
  },
  {
    id: "story",
    label: "Story",
    detail: "Montée verticale",
    motions: ["pan-up", "zoom-in"],
  },
];
