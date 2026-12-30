import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { api, ApiError } from "@/src/api";

export type ReportName = "seller" | "platform" | "demand" | "payments" | "transactions";
export type ExportAction = "print" | "pdf" | "xlsx";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Le serveur a déjà assaini le nom ; on écarte seulement ce qui ferait un
 * chemin. Le raccourcir ferait perdre « .xlsx » ou « .pdf » aux longues périodes.
 */
const localName = (fileName: string) => fileName.replace(/[^\w.-]+/g, "-");

/** A4 en points, portrait ou paysage selon la page reçue. */
function paper(html: string) {
  return html.includes("size: A4 landscape") ? { width: 842, height: 595 } : { width: 595, height: 842 };
}

/** Le navigateur imprime la page seule, pas l'application autour. */
function printOnWeb(html: string) {
  return new Promise<void>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        frame.remove();
        reject(new Error("Impression impossible dans ce navigateur."));
        return;
      }
      win.focus();
      win.print();
      // La boîte d'impression lit encore la page : on la retire après coup.
      setTimeout(() => frame.remove(), 60_000);
      resolve();
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

function downloadOnWeb(base64: string, fileName: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function share(uri: string, mimeType: string, UTI: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Le partage n’est pas disponible sur cet appareil.");
  }
  await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle: "Envoyer le rapport" });
}

/**
 * Imprime ou enregistre un rapport. `query` : la période et les filtres de
 * l'écran (`period=30d`, `group=purchases`…), sans le point d'interrogation.
 */
export async function exportReport(report: ReportName, query: string, action: ExportAction) {
  const format = action === "xlsx" ? "xlsx" : "pdf";
  const tz = new Date().getTimezoneOffset();
  const file = await api<{ fileName?: string; html?: string; xlsx?: string }>(
    `/api/reports/export?report=${report}&format=${format}&tz=${tz}${query ? `&${query}` : ""}`,
  );
  const fileName = file.fileName ?? `rapport.${format}`;

  if (action === "xlsx") {
    if (!file.xlsx) throw new ApiError(400, "Le site doit être mis à jour pour exporter ce rapport.");
    if (Platform.OS === "web") {
      downloadOnWeb(file.xlsx, fileName);
      return;
    }
    const target = `${FileSystem.cacheDirectory}${localName(fileName)}`;
    await FileSystem.writeAsStringAsync(target, file.xlsx, { encoding: FileSystem.EncodingType.Base64 });
    await share(target, XLSX_MIME, "org.openxmlformats.spreadsheetml.sheet");
    return;
  }

  if (!file.html) throw new ApiError(400, "Le site doit être mis à jour pour exporter ce rapport.");
  if (Platform.OS === "web") {
    // Sur le web, « Enregistrer en PDF » se choisit dans la boîte d'impression.
    await printOnWeb(file.html);
    return;
  }
  if (action === "print") {
    await Print.printAsync({ html: file.html, ...paper(file.html) });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html: file.html, ...paper(file.html) });
  const target = `${FileSystem.cacheDirectory}${localName(fileName)}`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  await FileSystem.moveAsync({ from: uri, to: target });
  await share(target, "application/pdf", "com.adobe.pdf");
}
