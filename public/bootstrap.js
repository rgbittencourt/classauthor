import { establishClassClavisSession, installClassClavisFetch } from "./classclavis-session.js?v=20261204-classclavis";

const gate = document.querySelector("#classclavis-access-gate");
const title = document.querySelector("#classclavis-access-title");
const message = document.querySelector("#classclavis-access-message");
const local = ["localhost", "127.0.0.1"].includes(location.hostname);

try {
  if (!local) {
    const session = await establishClassClavisSession();
    installClassClavisFetch(session, window);
  }
  gate?.remove();
  document.body.classList.remove("classclavis-pending");
  await import("./app.js?v=20261204-classclavis");
} catch (error) {
  document.body.classList.add("classclavis-denied");
  if (title) title.textContent = "Abra o ClassAuthor pelo ClassAtrium";
  if (message) message.textContent = error?.message === "application_not_licensed"
    ? "Sua licença do ClassAuthor foi revogada ou encerrada."
    : "O endereço direto não libera o estúdio. Entre pelo ClassAtrium para confirmar sua licença.";
}
