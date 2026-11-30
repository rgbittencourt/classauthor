import test from "node:test";
import assert from "node:assert/strict";
import { planningOnlyAfterKeyChange, serverAiAvailable } from "../public/session-ai.js";

test("chave própria substitui o modo somente planejamento e sua remoção restaura a política do servidor", () => {
  let planningOnlySession = true;

  assert.equal(serverAiAvailable(true, planningOnlySession), false);
  assert.equal(planningOnlyAfterKeyChange(planningOnlySession, false), true, "sem mudança de chave, mantém o modo somente planejamento");

  planningOnlySession = planningOnlyAfterKeyChange(planningOnlySession, true);
  assert.equal(planningOnlySession, false);
  assert.equal(serverAiAvailable(true, planningOnlySession), true);

  planningOnlySession = planningOnlyAfterKeyChange(planningOnlySession, false);
  assert.equal(planningOnlySession, false, "remover a chave própria não reativa uma restrição já substituída");
  assert.equal(serverAiAvailable(true, planningOnlySession), true);
  assert.equal(serverAiAvailable(false, planningOnlySession), false, "a chave própria não configura IA no servidor");
});
