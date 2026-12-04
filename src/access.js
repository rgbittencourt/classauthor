import { timingSafeEqual } from "node:crypto";
import { readUserKeys, runWithUserKeys } from "./user-keys.js";

const CLASSCLAVIS_APP = "classauthor";
const CLASSCLAVIS_CAPABILITY = "app.launch";
const DEFAULT_CLASSCLAVIS_API = "https://classclavis-homologacao.rogerio-bittencourt-1a9.workers.dev/api/v1";
const CLASSCLAVIS_VERIFIED = Symbol("classclavisVerified");
const LEGACY_CLASSATELIER_ACTIONS = new Set(["figure", "slides", "captions", "videosummary"]);

export function accessRequired() {
  return Boolean(process.env.AULA_ACCESS_CODE);
}

// O código de acesso confere (ou o servidor não exige código).
export function hasServerAccess(request) {
  const expected = process.env.AULA_ACCESS_CODE;
  if (!expected) return true;
  const supplied = request.headers["x-aula-access-code"];
  if (typeof supplied !== "string" || !supplied.length) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Passa quem tem o código OU quem traz a própria chave de IA (e então gasta só a sua, nunca a do servidor).
export function hasValidAccess(request) {
  return hasServerAccess(request) || Boolean(readUserKeys(request).aiKey);
}

export function classClavisRequired() {
  if (process.env.CLASSCLAVIS_ENFORCE === "false") return false;
  return process.env.CLASSCLAVIS_ENFORCE === "true" || process.env.VERCEL === "1";
}

export function isLegacyClassAtelierIntegration(request) {
  const origin = String(request?.headers?.origin || request?.headers?.get?.("origin") || "").replace(/\/$/, "");
  const extra = String(process.env.AULA_CORS_ORIGINS || "").split(",").map((item) => item.trim().replace(/\/$/, "")).filter(Boolean);
  const allowedOrigin = origin === "https://rgbittencourt.github.io" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || extra.includes(origin);
  return allowedOrigin && LEGACY_CLASSATELIER_ACTIONS.has(String(request?.body?.action || ""));
}

export async function verifyClassClavisAccess(request, fetchImpl = globalThis.fetch) {
  if (!classClavisRequired()) return { valid: true, bypassed: true };
  if (request?.[CLASSCLAVIS_VERIFIED]) return request[CLASSCLAVIS_VERIFIED];
  const supplied = request?.headers?.["x-classclavis-session"] || request?.headers?.get?.("x-classclavis-session");
  if (typeof supplied !== "string" || !supplied.trim()) {
    const error = new Error("Abra o ClassAuthor pelo ClassAtrium para confirmar sua licença.");
    error.status = 401; error.code = "CLASSCLAVIS_SESSION_MISSING";
    throw error;
  }
  const apiBase = String(process.env.CLASSCLAVIS_API_URL || DEFAULT_CLASSCLAVIS_API).replace(/\/$/, "");
  let response;
  try {
    response = await fetchImpl(`${apiBase}/application-sessions/verify`, {
      method: "POST",
      headers: { Authorization: `Bearer ${supplied.trim()}`, "Content-Type": "application/json" },
      body: "{}"
    });
  } catch {
    const error = new Error("O ClassClavis está temporariamente indisponível. Tente novamente em instantes.");
    error.status = 503; error.code = "CLASSCLAVIS_UNAVAILABLE";
    throw error;
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.valid || result.app !== CLASSCLAVIS_APP || !result.capabilities?.includes(CLASSCLAVIS_CAPABILITY)) {
    const error = new Error(result.error === "application_not_licensed"
      ? "Sua licença do ClassAuthor foi revogada ou encerrada."
      : "A sessão não autoriza o uso do ClassAuthor. Abra novamente pelo ClassAtrium.");
    error.status = 403; error.code = result.error || "CLASSCLAVIS_SESSION_DENIED";
    throw error;
  }
  const verified = { valid: true, app: result.app, capabilities: result.capabilities, expiresAt: result.expiresAt };
  if (request) request[CLASSCLAVIS_VERIFIED] = verified;
  return verified;
}

export function withClassClavisAccess(handler) {
  return async function classClavisAccessHandler(request, response) {
    if (request?.method === "OPTIONS") return handler(request, response);
    // Compatibilidade temporária: estas quatro rotas já são consumidas pelo ClassAtelier
    // publicado, com CORS e a política AULA_ACCESS_CODE/chave própria dos próprios handlers.
    // Remover quando o ClassAtelier transportar sua sessão ClassClavis.
    if (isLegacyClassAtelierIntegration(request)) return handler(request, response);
    try {
      await verifyClassClavisAccess(request);
      return handler(request, response);
    } catch (error) {
      return response.status(error.status || 503).json({ ok: false, error: error.message, code: error.code || "CLASSCLAVIS_ACCESS_ERROR" });
    }
  };
}

// Abre, para cada pedido, o contexto com as chaves próprias e a permissão de usar as chaves do servidor.
export function withKeyContext(handler) {
  return function keyContextHandler(request, response) {
    const keys = readUserKeys(request);
    const context = { aiKey: keys.aiKey, youtubeKey: keys.youtubeKey, provider: keys.provider, serverKeysAllowed: hasServerAccess(request) };
    return runWithUserKeys(context, () => handler(request, response));
  };
}
