import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("workspace desktop conserva rolagem global de segurança", () => {
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /body\.workspace-active\{overflow-x:hidden;overflow-y:auto\}/);
  assert.match(css, /\.page-shell\{height:auto;min-height:100vh;overflow:visible\}/);
  assert.doesNotMatch(css, /body\.workspace-active\{overflow:hidden\}/);
});
