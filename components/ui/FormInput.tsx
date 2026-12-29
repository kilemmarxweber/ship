import type { ComponentProps } from "react";

import { LabeledInput } from "@/components/shipments/parts";
import { useColors } from "@/src/use-colors";

/** Champ de formulaire, dans le même cadre que le choix de ville et le téléphone. */
export function FormInput({ style, ...input }: ComponentProps<typeof LabeledInput>) {
  const c = useColors();
  return (
    <LabeledInput
      style={[{ borderWidth: 1, borderColor: c.fieldBorder, backgroundColor: c.fieldBg }, style]}
      {...input}
    />
  );
}
