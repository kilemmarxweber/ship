/**
 * Filmer dans le navigateur : expo-camera sait y photographier, pas y filmer.
 * On enregistre donc le flux de l'aperçu, avec le micro.
 *
 * MP4 seulement : le serveur refuse une vidéo dont il ne lit pas la durée, et
 * le WebM d'un navigateur ne la contient pas.
 */
const TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"];

const mp4Type = () =>
  typeof MediaRecorder === "undefined" ? undefined : TYPES.find((type) => MediaRecorder.isTypeSupported(type));

export const canRecordWeb = () => Boolean(mp4Type());

export type WebVideo = { uri: string; fileName: string; mimeType: string; duration: number };

export type WebRecording = {
  stop: () => void;
  /** Fermeture de la caméra : rien n'est gardé. */
  cancel: () => void;
  done: Promise<WebVideo | null>;
};

export async function startWebRecording(preview: MediaStream, maxSeconds: number): Promise<WebRecording> {
  const mimeType = mp4Type();
  if (!mimeType) throw new Error("Ce navigateur ne sait pas filmer ici.");
  let mic: MediaStream | null = null;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    /* micro refusé : la vidéo sera muette */
  }
  const recorder = new MediaRecorder(
    new MediaStream([...preview.getVideoTracks(), ...(mic?.getAudioTracks() ?? [])]),
    { mimeType },
  );
  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let cancelled = false;
  const stop = () => {
    if (recorder.state !== "inactive") recorder.stop();
  };
  const timer = setTimeout(stop, maxSeconds * 1000);
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const done = new Promise<WebVideo | null>((resolve, reject) => {
    recorder.onstop = () => {
      clearTimeout(timer);
      mic?.getTracks().forEach((track) => track.stop());
      if (cancelled) return resolve(null);
      const blob = new Blob(chunks, { type: "video/mp4" });
      if (!blob.size) return reject(new Error("Enregistrement impossible"));
      resolve({
        uri: URL.createObjectURL(blob),
        fileName: "camera.mp4",
        mimeType: "video/mp4",
        duration: Math.min(Date.now() - startedAt, maxSeconds * 1000),
      });
    };
  });
  recorder.start();
  return {
    stop,
    cancel: () => {
      cancelled = true;
      stop();
    },
    done,
  };
}
