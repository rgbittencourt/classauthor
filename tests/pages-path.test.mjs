import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("assets locais do shell usam caminhos relativos em GitHub Pages de projeto", () => {
  const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  const localReferences = references.filter((reference) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference));
  const appScript = html.match(/<script\s+type="module"\s+src="([^"]+)"/i)?.[1];

  assert.ok(localReferences.length > 0, "o shell deve manter assets locais");
  assert.ok(localReferences.every((reference) => !reference.startsWith("/")), "assets locais não devem apontar para a raiz do domínio");
  assert.equal(appScript, "./bootstrap.js?v=20261204-classclavis");
  assert.equal(new URL(appScript, "https://rgbittencourt.github.io/classauthor/").pathname, "/classauthor/bootstrap.js");
  assert.equal(new URL(appScript, "https://example.test/").pathname, "/bootstrap.js");
});
