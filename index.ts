// Android : fin des textes coupée (police mesurée ≠ police dessinée sur
// OnePlus, OPPO…). Doit rester le tout premier import, avant tout rendu.
import "./src/android-text-fix";

// Point d'entrée : la tâche des notifications (boutons « Répondre » /
// « Marquer comme lu », app fermée sur Android) doit être définie avant
// tout le reste, y compris quand le système réveille l'app sans écran.
import "./src/push";
import "expo-router/entry";
