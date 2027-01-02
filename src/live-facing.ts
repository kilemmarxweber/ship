import type { LiveFacing } from "@/src/live-quality";

/** Caméra choisie à la préparation du direct : le direct démarre avec la même. */
let facing: LiveFacing = "user";

export const liveFacing = () => facing;

export function setLiveFacing(next: LiveFacing) {
  facing = next;
}
