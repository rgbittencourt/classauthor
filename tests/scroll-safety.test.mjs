import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("workspace desktop conserva rolagem global de segurança", () => {
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  const studioCss = readFileSync(new URL("../public/studio-ui.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(css, /body\.workspace-active\{overflow-x:hidden;overflow-y:auto\}/);
  assert.match(css, /\.page-shell\{height:auto;min-height:100vh;overflow:visible\}/);
  assert.doesNotMatch(css, /body\.workspace-active\{overflow:hidden\}/);
  assert.match(studioCss, /\.welcome-screen\s*\{[\s\S]*?position: fixed;[\s\S]*?overflow-y: auto;/);
  assert.match(studioCss, /body\.studio-ready:not\(\.welcome-active\)\s*\{\s*overflow-x: hidden;\s*overflow-y: auto;/);
  assert.doesNotMatch(studioCss, /body\.studio-ready:not\(\.welcome-active\)\s*\{\s*overflow: hidden;/);
  assert.match(html, /Validando seu acesso…/);
  assert.match(html, /class="classclavis-denial-only"/);
});
