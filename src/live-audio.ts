import { AndroidAudioTypePresets, AudioSession } from "@livekit/react-native";
import { Platform } from "react-native";

/** Casque ou Bluetooth s'ils sont branchés, sinon haut-parleur — l'écouteur en dernier. */
const LIVE_OUTPUTS = ["bluetooth", "headset", "speaker", "earpiece"] as const;

/**
 * Spectateur : son « média », comme une vidéo. Android l'envoie au haut-parleur,
 * passe seul au casque ou au Bluetooth, et les touches règlent le volume média.
 * Micro publié : mode appel (annulation d'écho du téléphone), au volume d'appel.
 */
export function liveAudioConfig(talk: boolean) {
  return {
    android: {
      preferredOutputList: [...LIVE_OUTPUTS],
      audioTypeOptions: talk
        ? AndroidAudioTypePresets.communication
        : AndroidAudioTypePresets.media,
    },
    ios: { defaultOutput: "speaker" as const },
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let audioGate: Promise<void> = Promise.resolve();

function queue(run: () => Promise<void>) {
  const next = audioGate.then(run, run);
  audioGate = next.catch(() => undefined);
  return next;
}

async function stopSession() {
  await AudioSession.stopAudioSession();
  // L'arrêt natif Android est asynchrone : un redémarrage trop rapide serait ignoré.
  if (Platform.OS === "android") await wait(200);
}

/** Fin du live. Un autre live ouvert aussitôt attend son tour. */
export function stopLiveAudio() {
  return queue(stopSession).catch(() => undefined);
}

/**
 * Démarre la session audio du live. Au changement de rôle (viewer ↔ sur scène),
 * on redémarre la session : passer en mode appel en cours de route peut envoyer
 * le son dans l'écouteur.
 */
export function startLiveAudio(talk: boolean, restart: boolean) {
  // Tout de suite, sans attendre la file : le lecteur du live garde le réglage
  // trouvé à sa création. En retard, un spectateur entendrait dans l'écouteur.
  const configured = AudioSession.configureAudio(liveAudioConfig(talk));
  return queue(async () => {
    await configured;
    if (restart && Platform.OS === "android") await stopSession();
    await AudioSession.startAudioSession();
    if (Platform.OS !== "android") return;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const outputs = await AudioSession.getAudioOutputs().catch(() => []);
      if (outputs.length) break;
      // Session pas encore là : on relance.
      if (attempt === 3) await AudioSession.startAudioSession();
      await wait(150);
    }
  });
}

const OUTPUT_CHECK_MS = 1_500;

/**
 * Micro publié, sur Android : une sortie choisie à la main le reste, même si un
 * casque arrive. On rechoisit donc la meilleure à chaque branchement ou retrait
 * pendant le live. Renvoie l'arrêt. iPhone : le système suit seul.
 */
export function followLiveOutputs() {
  if (Platform.OS !== "android") return () => undefined;
  let current: string | undefined;
  let busy = false;
  let stopped = false;
  const check = async () => {
    if (busy) return;
    busy = true;
    try {
      const outputs = await AudioSession.getAudioOutputs();
      const best = LIVE_OUTPUTS.find((output) => outputs.includes(output));
      if (stopped || !best || best === current) return;
      await AudioSession.selectAudioOutput(best);
      current = best;
    } catch {
      /* le prochain contrôle réessaie */
    } finally {
      busy = false;
    }
  };
  void check();
  const timer = setInterval(() => void check(), OUTPUT_CHECK_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
