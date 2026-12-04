import test from "node:test";
import assert from "node:assert/strict";
import { isLegacyClassAtelierIntegration, verifyClassClavisAccess } from "../src/access.js";

async function enforced(run) {
  const before = process.env.CLASSCLAVIS_ENFORCE;
  process.env.CLASSCLAVIS_ENFORCE = "true";
  try { await run(); } finally { if (before === undefined) delete process.env.CLASSCLAVIS_ENFORCE; else process.env.CLASSCLAVIS_ENFORCE = before; }
}

test("bloqueia operação sem sessão ClassClavis", async () => enforced(async () => {
  await assert.rejects(() => verifyClassClavisAccess({ headers: {} }, async () => { throw new Error("não deveria chamar"); }), (error) => error.status === 401 && error.code === "CLASSCLAVIS_SESSION_MISSING");
}));

test("aceita somente sessão válida do ClassAuthor com app.launch", async () => enforced(async () => {
  const request = { headers: { "x-classclavis-session": "sessao" } };
  const verified = await verifyClassClavisAccess(request, async (url, init) => {
    assert.match(url, /application-sessions\/verify$/);
    assert.equal(init.headers.Authorization, "Bearer sessao");
    return { ok: true, json: async () => ({ valid: true, app: "classauthor", capabilities: ["app.launch"], expiresAt: "2026-12-04T20:00:00Z" }) };
  });
  assert.equal(verified.app, "classauthor");
}));

test("recusa sessão válida de outra ferramenta", async () => enforced(async () => {
  await assert.rejects(() => verifyClassClavisAccess({ headers: { "x-classclavis-session": "sessao" } }, async () => ({
    ok: true, json: async () => ({ valid: true, app: "classacervo", capabilities: ["app.launch"] })
  })), (error) => error.status === 403);
}));

test("preserva somente as ações legadas conhecidas vindas da origem do ClassAtelier", () => {
  assert.equal(isLegacyClassAtelierIntegration({ headers: { origin: "https://rgbittencourt.github.io" }, body: { action: "figure" } }), true);
  assert.equal(isLegacyClassAtelierIntegration({ headers: { origin: "https://rgbittencourt.github.io" }, body: { action: "production" } }), false);
  assert.equal(isLegacyClassAtelierIntegration({ headers: { origin: "https://example.test" }, body: { action: "figure" } }), false);
});
