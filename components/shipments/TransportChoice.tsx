import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Radio } from "@/components/shipments/parts";
import { formatEstimate } from "@/src/product-measures";
import {
  arrivalText,
  customsText,
  delayText,
  isAbroad,
  MODE_ICON,
  MODE_LABEL,
  tripModes,
  tripOption,
  tripPlace,
  tripPrice,
  type TransportMode,
  type Trip,
} from "@/src/shipments";
import { colors } from "@/src/theme";

/**
 * Panier : boutique dans une autre ville. Le prix affiché est une estimation ;
 * rien n'est débité pour le transport à la commande.
 */
export function TransportChoice({
  trips,
  mode,
  onMode,
}: {
  /** Un trajet par boutique concernée. */
  trips: Trip[];
  mode: TransportMode | null;
  onMode: (mode: TransportMode) => void;
}) {
  const only = trips.length === 1 ? trips[0] : null;
  const to = tripPlace(trips[0], "to");
  const weight = only ? formatEstimate(only.estimatedWeight) : null;
  const abroad = isAbroad(trips);
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="cube-outline" size={18} color={colors.primary} />
        <Text style={styles.title}>{only ? `Envoi de ${tripPlace(only, "from")} à ${to}` : `Envois vers ${to}`}</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Moyen de transport" style={{ gap: 8 }}>
        {tripModes(trips).map((value) => {
          const selected = value === mode;
          const option = only?.options.find((o) => o.mode === value);
          const delay = option ? delayText(option.minDays, option.maxDays) : null;
          const price = option && only ? tripPrice(option, only.estimatedWeight) : null;
          const customs = option && only?.kind === "INTERNATIONAL" ? customsText(option) : null;
          return (
            <Pressable
              key={value}
              onPress={() => onMode(value)}
              accessibilityRole="radio"
              aria-checked={selected}
              accessibilityLabel={[MODE_LABEL[value], price, customs, delay].filter(Boolean).join(", ")}
              style={[styles.option, selected && styles.optionOn]}
            >
              <Ionicons name={MODE_ICON[value]} size={20} color={selected ? colors.primary : colors.muted} />
              <Text style={styles.mode}>{MODE_LABEL[value]}</Text>
              {price ? (
                <View style={styles.priceBox}>
                  <Text style={styles.price}>{price}</Text>
                  {customs ? <Text style={styles.delay}>{customs}</Text> : null}
                  {delay ? <Text style={styles.delay}>{delay}</Text> : null}
                </View>
              ) : null}
              <Radio selected={selected} />
            </Pressable>
          );
        })}
      </View>
      {only
        ? null
        : trips.map((trip, index) => {
            const option = tripOption(trip, mode);
            const delay = delayText(option.minDays, option.maxDays);
            return (
              <Text key={index} style={styles.text}>
                Depuis {tripPlace(trip, "from")} : {MODE_LABEL[option.mode]} · {tripPrice(option, trip.estimatedWeight)}
                {trip.kind === "INTERNATIONAL" ? ` · ${customsText(option)}` : ""}
                {delay ? ` · ${delay}` : ""}
              </Text>
            );
          })}
      <Text style={styles.text}>
        {abroad
          ? "Envoi vers un autre pays. Tu paies maintenant les articles seulement. La boutique pèse le colis et t’envoie le prix exact : transport, douane et formalités, et autres frais éventuels, chacun sur sa ligne. Rien n’est débité sans ton accord."
          : "Tu paies maintenant les articles seulement. La boutique pèse le colis et t’envoie le prix exact du transport : rien n’est débité sans ton accord."}
      </Text>
      <Text style={[styles.text, { color: colors.muted }]}>
        {weight ? `Poids estimé : ${weight}. ` : ""}
        {arrivalText(trips, to)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,102,0,0.4)",
    backgroundColor: "rgba(255,102,0,0.08)",
    padding: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "800" },
  option: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionOn: { borderColor: colors.primary },
  mode: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "800" },
  priceBox: { alignItems: "flex-end" },
  price: { color: "#fff", fontSize: 13, fontWeight: "700" },
  delay: { color: colors.muted, fontSize: 12 },
  text: { color: "#fff", fontSize: 12, lineHeight: 18 },
});
