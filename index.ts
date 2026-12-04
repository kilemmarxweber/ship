// Point d'entrée : la tâche des notifications (boutons « Répondre » /
// « Marquer comme lu », app fermée sur Android) doit être définie avant
// tout le reste, y compris quand le système réveille l'app sans écran.
import "./src/push";
import "expo-router/entry";
