/**
 * Choix de la vidéo dans le studio. Par défaut : aucune animation, la photo
 * reste telle qu'elle a été ajoutée. La vidéo n'existe que si la personne
 * choisit un modèle. `null` = « Sans modèle ».
 */
import { isVideoUrl } from "@/src/api";
import { defaultDurationMs, type TemplateId } from "@/src/montage/templates";

export type VideoChoice = {
  templateId: TemplateId;
  /** null = durée automatique (selon le nombre de photos). */
  durationMs: number | null;
};

export type VideoPlan = {
  templateId: TemplateId;
  durationMs: number;
};

/** Vidéo à faire, ou null (« Sans modèle », pas de photo, une vidéo importée). */
export function resolveVideo(choice: VideoChoice | null, images: string[]): VideoPlan | null {
  if (!choice || !images.length) return null;
  if (images.some((url) => isVideoUrl(url))) return null;
  return {
    templateId: choice.templateId,
    durationMs: choice.durationMs ?? defaultDurationMs(images.length),
  };
}
