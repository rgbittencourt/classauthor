import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { parseHTML } from "linkedom";
import { APP_VERSION } from "../src/version.js";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const { document } = parseHTML(html);
const footer = document.querySelector(".site-footer");

test("barra institucional reúne IFSC, autoria e INOVALAB fora das áreas de conteúdo", () => {
  assert.ok(footer);
  assert.equal(document.querySelectorAll(".site-footer").length, 1);
  assert.equal(footer.closest("#course-form"), null);
  assert.equal(footer.querySelector(".studio-footer-line").children.length, 4);
  assert.equal(footer.getAttribute("aria-label"), "Créditos de desenvolvimento e identificação institucional");
  assert.match(footer.querySelector(".studio-footer-institution").textContent, /Instituto Federal.*de Santa Catarina/);
  assert.match(footer.textContent, /Câmpus Florianópolis–Continente/);
  assert.equal(footer.querySelector(".studio-footer-credit > strong").textContent, "Prof. Rogério Bittencourt");
  assert.match(footer.querySelector(".studio-footer-signature").textContent, /INOVALAB/);
  assert.match(footer.querySelector(".studio-footer-signature").textContent, /Laboratório de Inovação e Tecnologia Educacional/);
  const wordmark = footer.querySelector(".studio-footer-wordmark");
  assert.equal(wordmark.childNodes[0].textContent, "Class");
  assert.equal(wordmark.querySelector(".studio-footer-author").textContent, "Author");
  const ecosystemLabel = footer.querySelector(".studio-footer-ecosystem-name");
  assert.equal(ecosystemLabel.textContent, "Class");
  assert.equal(ecosystemLabel.tagName, "EM");
  assert.match(footer.querySelector(".studio-footer-meta > span").textContent, /O ClassAuthor integra o Ecossistema Digital de Aprendizagem Class/);
  assert.doesNotMatch(footer.textContent, /versão de teste|Compatível com ClassAtelier/i);
  const css = readFileSync(new URL("../public/studio-ui.css", import.meta.url), "utf8");
  assert.match(css, /\.studio-footer-author,\s*\.studio-footer-ecosystem-name\s*\{[^}]*color:\s*var\(--coral\)[^}]*font-family:\s*var\(--display-font, Georgia, "Times New Roman", serif\)[^}]*font-style:\s*italic/);
  assert.equal(footer.querySelector(".semver").textContent, `v${APP_VERSION}`);
});

test("rodapé reutiliza as marcas disponíveis e mantém o link GitHub seguro", () => {
  const images = [...footer.querySelectorAll("img")];
  assert.deepEqual(images.map((image) => image.alt), ["IFSC", "INOVALAB"]);
  images.forEach((image) => {
    assert.ok(existsSync(new URL(`../public/${image.getAttribute("src").replace(/^\.\//, "")}`, import.meta.url)));
  });
  const github = footer.querySelector("a");
  assert.equal(github.href, "https://github.com/rgbittencourt");
  assert.equal(github.target, "_blank");
  assert.ok(github.rel.split(/\s+/).includes("noopener"));
  assert.ok(github.rel.split(/\s+/).includes("noreferrer"));
  assert.equal(document.querySelector(".welcome-hero-footer .semver").textContent, `v${APP_VERSION}`);
});

test("a barra fina permanece disponível desde a capa e reserva espaço abaixo da entrada", () => {
  const css = readFileSync(new URL("../public/studio-ui.css", import.meta.url), "utf8");
  assert.equal(document.body.classList.contains("welcome-active"), true);
  assert.equal(footer.classList.contains("hidden"), false);
  assert.doesNotMatch(css, /body\.welcome-active \.site-footer\s*[,\{]/);
  assert.match(css, /body \.site-footer\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /body \.site-footer\s*\{[^}]*min-height:\s*44px/);
  assert.match(css, /\.studio-footer-line\s*\{[^}]*min-height:\s*31px/);
  assert.match(css, /body\.welcome-active \.welcome-screen\s*\{[^}]*padding-bottom:[^}]*--studio-footer-height/);
  assert.match(css, /body\.welcome-active \.welcome-hero-footer\s*\{[^}]*display:\s*none/);
});
