import Constants from "expo-constants";
import { Platform } from "react-native";

import {
    isRateLimitedError,
    retryAfterMs,
    securityHeaders,
} from "@/src/security/security-client";
import {
    errorText,
    friendlyError,
    isTechnicalMessage,
    kindFromStatus,
    networkKind,
    UserFacingError,
    type ErrorKind,
} from "@/src/errors";
import { useSession } from "@/src/session";
import { askPin, type PinContext } from "@/src/wallet-pin-prompt";

function devHost() {
  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(":")[0];
  if (host && host !== "localhost" && host !== "127.0.0.1") return host;
  if (Platform.OS === "android") return "10.0.2.2";
  return "localhost";
}

const PROD_API = "https://shipshop.klambocore.com";

export function apiOrigin() {
  // Dev : EXPO_PUBLIC_API_URL > localhost shop. Ne pas prendre extra.apiUrl
  // (souvent la prod) sinon le picker events / toggle challenges voient une autre DB.
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  if (__DEV__) return `http://${devHost()}:3000`;
  const extraUrl = String(
    (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ??
      "",
  )
    .trim()
    .replace(/\/$/, "");
  if (extraUrl) return extraUrl;
  return PROD_API;
}

export function mediaUrl(path: string | null | undefined) {
  if (!path) return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("file://") ||
    trimmed.startsWith("content://") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(trimmed)) {
    return trimmed.replace(
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i,
      apiOrigin(),
    );
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const origin = apiOrigin();
  return `${origin}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

/** Alias used by offline media prefetch / cache writers. */
export function remoteMediaUrl(path: string | null | undefined) {
  return mediaUrl(path);
}

export function isVideoUrl(url: string) {
  if (!url) return false;
  // Local offline cache files keep their extension: …/hash.mp4
  const clean = url.split("?")[0]?.split("#")[0] ?? url;
  return /\.(mp4|webm|mov|m4v|mkv|avi|3gp)$/i.test(clean);
}

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(
    status: number,
    message: string,
    body: Record<string, unknown> = {},
  ) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

function cleanApiMessage(raw: string, status: number) {
  const fromStatus = errorText(kindFromStatus(status));
  if (/<!DOCTYPE|<html|turbopack|__nextjs/i.test(raw)) return fromStatus;
  const text = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/too many requests|rate.?limit|trop de requ[eê]tes/i.test(text)) {
    return errorText("rateLimited");
  }
  // Message technique, vide, ou erreur serveur : phrase explicative traduite.
  if (!text || isTechnicalMessage(text) || status >= 500) return fromStatus;
  return text.slice(0, 220);
}

function readApiBody(text: string): Record<string, unknown> {
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { error: String(parsed) };
  } catch {
    return {};
  }
}

function failFromResponse(status: number, text: string): never {
  const data = readApiBody(text);
  const raw =
    (typeof data.error === "string" && data.error) ||
    (typeof data.message === "string" && data.message) ||
    text;
  const error = new ApiError(status, cleanApiMessage(raw, status), data);
  (error as ApiError & { rawMessage?: string }).rawMessage = raw.slice(0, 500);
  throw error;
}

/**
 * fetch() qui ne laisse jamais remonter « Network request failed » /
 * « Failed to fetch » : l'erreur devient un message clair (hors ligne,
 * serveur injoignable, délai dépassé) dans la langue de l'utilisateur.
 */
async function safeFetch(
  input: string,
  init?: RequestInit,
  kind?: ErrorKind,
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (cause) {
    const raw = cause instanceof Error ? cause.message : String(cause);
    let message = friendlyError(cause);
    if (kind && networkKind() !== "offline" && message === errorText("unreachable")) {
      message = errorText(kind);
    }
    const error = new ApiError(0, message, {});
    (error as ApiError & { rawMessage?: string }).rawMessage = raw;
    throw error;
  }
}

async function requestHeaders(init?: RequestInit) {
  const token = useSession.getState().token;
  const headers = new Headers(init?.headers);
  headers.set("Accept", "application/json");
  headers.set("Origin", "shipshop://app");
  const sec = await securityHeaders();
  for (const [key, value] of Object.entries(sec)) headers.set(key, value);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return headers;
}

/**
 * Portefeuille protégé par un PIN : le premier envoi est refusé sans rien
 * faire ; on demande le code (ou on le fait créer), on ouvre la validation,
 * puis on renvoie.
 */
async function withPin<T>(
  path: string,
  init: RequestInit | undefined,
  pin: PinContext | undefined,
  send: (headers: Record<string, string>) => Promise<T>,
) {
  try {
    return await send({});
  } catch (error) {
    const code = error instanceof ApiError ? error.body.code : null;
    const setup = code === "PIN_SETUP_REQUIRED";
    if ((code !== "PIN_REQUIRED" && !setup) || init?.method?.toUpperCase() !== "POST") throw error;
    const amounts = pin?.amounts ?? [];
    return askPin<T>({
      setup,
      title: pin?.title,
      amounts,
      submit: async (value) => {
        const open = await request<{ challengeId: string }>("/api/wallet/challenge", {
          method: "POST",
          body: JSON.stringify({
            path,
            body: typeof init.body === "string" ? JSON.parse(init.body) : {},
            amounts: amounts.map((row) => ({ currency: row.currency, amountCents: row.cents })),
          }),
        });
        return send({ "X-Payment-Challenge": open.challengeId, "X-Wallet-Pin": value });
      },
    });
  }
}

let shopWritten: (() => void) | null = null;

/** Prévenu après chaque modification réussie d'un Business. */
export function onShopWrite(listener: () => void) {
  shopWritten = listener;
}

const SHOP_WRITE = /^\/api\/(shops|seller\/onboard)\b/;

/** `pin` : montant affiché à l'écran, pour les routes qui dépensent. */
export function api<T>(path: string, init?: RequestInit & { pin?: PinContext }): Promise<T> {
  const { pin, ...rest } = init ?? {};
  return withPin(path, rest, pin, (extra) => {
    const headers = new Headers(rest.headers);
    for (const [key, value] of Object.entries(extra)) headers.set(key, value);
    return request<T>(path, { ...rest, headers });
  });
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await safeFetch(`${apiOrigin()}${path}`, {
    ...init,
    headers: await requestHeaders(init),
  });
  const text = await response.text();
  if (!response.ok) {
    if (response.status === 429) {
      const wait = retryAfterMs(response);
      const body = readApiBody(text);
      const msg = cleanApiMessage(
        String(body.error ?? body.message ?? text),
        429,
      );
      throw new ApiError(429, msg, { ...body, retryAfterMs: wait });
    }
    failFromResponse(response.status, text);
  }
  if ((init?.method ?? "GET") !== "GET" && SHOP_WRITE.test(path)) shopWritten?.();
  return readApiBody(text) as T;
}

export { isRateLimitedError, retryAfterMs };

export async function apiUpload<T>(
  path: string,
  form: FormData,
  /** Part envoyée, de 0 à 1 (l'envoi passe alors par XHR, aussi sur le web). */
  onProgress?: (sent: number) => void,
): Promise<T> {
  const token = useSession.getState().token;
  const url = `${apiOrigin()}${path}`;
  const text =
    Platform.OS === "web" && !onProgress
      ? await webUpload(url, form, token)
      : await nativeUpload(url, form, token, onProgress);
  return readApiBody(text) as T;
}

async function webUpload(url: string, form: FormData, token: string | null) {
  const headers = new Headers();
  headers.set("Accept", "application/json");
  headers.set("Origin", "shipshop://app");
  const sec = await securityHeaders();
  for (const [key, value] of Object.entries(sec)) headers.set(key, value);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await safeFetch(
    url,
    { method: "POST", headers, body: form },
    "upload",
  );
  const text = await response.text();
  if (!response.ok) {
    failFromResponse(response.status, text);
  }
  return text;
}

async function nativeUpload(
  url: string,
  form: FormData,
  token: string | null,
  onProgress?: (sent: number) => void,
) {
  const sec = await securityHeaders();
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    // Le navigateur refuse qu'on lui dicte « Origin ».
    if (Platform.OS !== "web") xhr.setRequestHeader("Origin", "shipshop://app");
    for (const [key, value] of Object.entries(sec)) {
      xhr.setRequestHeader(key, value);
    }
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.onload = () => {
      const text = xhr.responseText ?? "";
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(text);
        return;
      }
      try {
        failFromResponse(xhr.status, text);
      } catch (error) {
        reject(error);
      }
    };
    xhr.onerror = () =>
      reject(
        new UserFacingError(
          networkKind() === "offline" ? "offline" : "upload",
          "xhr.onerror",
        ),
      );
    xhr.ontimeout = () =>
      reject(new UserFacingError("timeout", "xhr.ontimeout"));
    // Avec une barre d'avancement, une connexion lente a le temps de finir.
    xhr.timeout = onProgress ? 600_000 : 120_000;
    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total) onProgress(event.loaded / event.total);
      };
    }
    xhr.send(form);
  });
}

type PaymentInit = RequestInit & {
  idempotencyKey: string;
  replayScope?: "CHECKOUT" | "ORDER" | "WITHDRAW" | "GIFT" | "TICKET" | "LIVE_PASS";
};

export function apiPayment<T>(path: string, init: PaymentInit & { pin?: PinContext }): Promise<T> {
  const { pin, ...rest } = init;
  return withPin(path, rest, pin, (extra) => sendPayment<T>(path, rest, extra));
}

async function sendPayment<T>(
  path: string,
  init: PaymentInit,
  extra: Record<string, string>,
): Promise<T> {
  const { idempotencyKey, replayScope, ...rest } = init;
  const headers = await requestHeaders(rest);
  headers.set("Idempotency-Key", idempotencyKey);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  try {
    const response = await fetch(`${apiOrigin()}${path}`, {
      ...rest,
      headers,
    });
    const text = await response.text();
    if (!response.ok) {
      failFromResponse(response.status, text);
    }
    return readApiBody(text) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const scope = replayScope ?? "CHECKOUT";
    try {
      const replay = await fetch(
        `${apiOrigin()}/api/payments/replay?scope=${encodeURIComponent(scope)}&key=${encodeURIComponent(idempotencyKey)}`,
        { headers: await requestHeaders() },
      );
      const text = await replay.text();
      if (replay.ok) return readApiBody(text) as T;
    } catch {
      // Toujours injoignable : message paiement ci-dessous.
    }
    throw new UserFacingError(
      networkKind() === "offline" ? "offline" : "payment",
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function authRequest(path: string, body: Record<string, unknown>) {
  const sec = await securityHeaders();
  const token = useSession.getState().token;
  const response = await safeFetch(`${apiOrigin()}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: "shipshop://app",
      ...sec,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    if (response.status === 429) {
      const body = readApiBody(text);
      throw new ApiError(
        429,
        cleanApiMessage(String(body.error ?? body.message ?? text), 429),
        body,
      );
    }
    failFromResponse(response.status, text);
  }
  const data = readApiBody(text);
  return {
    data,
    token: response.headers.get("set-auth-token"),
  };
}
