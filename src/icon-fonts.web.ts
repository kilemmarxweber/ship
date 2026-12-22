/**
 * Polices d'icônes sur le web : un téléchargement lent ne doit ni lever
 * d'erreur, ni laisser les icônes vides.
 *
 * `@expo/vector-icons` attend la police au montage de chaque icône. Passé 12 s,
 * expo-font rejette la promesse : toutes les icônes déjà montées affichent
 * l'erreur et restent vides, même quand le fichier finit par arriver.
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Font from "expo-font";

type IconInstance = {
  _mounted?: boolean;
  setState: (state: { fontIsLoaded: boolean }) => void;
};
type IconPrototype = { componentDidMount?: (this: IconInstance) => Promise<void> | void };

// Délai dépassé : la règle @font-face est déjà posée et le navigateur continue
// le téléchargement. On affiche l'icône, elle se dessine à l'arrivée du fichier.
for (const Icon of [Ionicons, MaterialCommunityIcons]) {
  const proto = Icon.prototype as unknown as IconPrototype;
  const mount = proto.componentDidMount;
  if (!mount) continue;
  proto.componentDidMount = async function (this: IconInstance) {
    try {
      await mount.call(this);
    } catch {
      if (this._mounted) this.setState({ fontIsLoaded: true });
    }
  };
}

// Ionicons sert partout : déclarée avant le premier rendu, les icônes
// s'affichent sans attendre. Au rendu statique (sans window), rien à faire ici.
if (typeof window !== "undefined") {
  void Font.loadAsync(Ionicons.font).catch(() => undefined);
}
