import test from "node:test";
import assert from "node:assert/strict";
import { establishClassClavisSession, exchangeClassClavisLaunch, importClassClavisLaunch, requestLicensedApplicationLaunch } from "../public/classclavis-session.js";

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}

test("importa a concessão do fragmento e limpa o endereço", () => {
  let cleaned = "";
  const result = importClassClavisLaunch({ hash: "#clavis=https%3A%2F%2Fclassclavis-homologacao.rogerio-bittencourt-1a9.workers.dev%2Fapi%2Fv1&grant=curta", pathname: "/", search: "" }, { replaceState: (_state, _title, value) => { cleaned = value; } });
  assert.deepEqual(result, { apiBase: "https://classclavis-homologacao.rogerio-bittencourt-1a9.workers.dev/api/v1", grant: "curta" });
  assert.equal(cleaned, "/");
});

test("recusa um servidor ClassClavis indicado por terceiros", () => {
  assert.throws(() => importClassClavisLaunch({ hash: "#clavis=https%3A%2F%2Fclavis.example%2Fapi%2Fv1&grant=curta", pathname: "/", search: "" }, { replaceState() {} }), /invalid_classclavis_url/);
});

test("recusa concessão destinada a outra ferramenta", async () => {
  await assert.rejects(() => exchangeClassClavisLaunch({ apiBase: "https://clavis.example/api/v1", grant: "curta" }, async () => ({
    ok: true, json: async () => ({ app: "classacervo", capabilities: ["app.launch"], sessionToken: "sessao" })
  })), /classauthor_authorization_denied/);
});

test("troca a concessão por sessão do ClassAuthor e guarda somente a sessão", async () => {
  const store = storage();
  const calls = [];
  const session = await establishClassClavisSession({
    location: { hash: "#clavis=http%3A%2F%2Flocalhost%3A4174%2Fapi%2Fv1&grant=curta", pathname: "/", search: "" },
    history: { replaceState() {} }, storage: store, now: Date.parse("2026-12-04T12:00:00Z"),
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.endsWith("/application-sessions")) return { ok: true, json: async () => ({ app: "classauthor", capabilities: ["app.launch"], sessionToken: "sessao", expiresAt: "2026-12-04T20:00:00Z" }) };
      return { ok: true, json: async () => ({ valid: true, app: "classauthor", capabilities: ["app.launch"], expiresAt: "2026-12-04T20:00:00Z" }) };
    }
  });
  assert.equal(session.sessionToken, "sessao");
  assert.deepEqual(calls, ["http://localhost:4174/api/v1/application-sessions", "http://localhost:4174/api/v1/application-sessions/verify"]);
  assert.doesNotMatch(store.getItem("classauthor.classclavisSession"), /curta/);
});

test("abre o ClassAtelier com uma concessão específica após conferir a licença", async () => {
  const url = await requestLicensedApplicationLaunch({ apiBase: "https://clavis.example/api/v1", sessionToken: "sessao-author" }, "classatelier", async (_url, init) => {
    assert.equal(init.headers.Authorization, "Bearer sessao-author");
    return { ok: true, json: async () => ({ allowed: true, launchUrl: "https://rgbittencourt.github.io/classatelier/", grantToken: "curta" }) };
  });
  assert.match(url, /classatelier\/#clavis=/);
  assert.match(url, /grant=curta/);
});
