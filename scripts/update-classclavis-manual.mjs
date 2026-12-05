import { readFile, writeFile } from "node:fs/promises";

const files = [new URL("../public/manual/index.html", import.meta.url), new URL("../manual/manual-class.html", import.meta.url)];
const anchor = '<h3 id="a-acesso">Como acessar</h3>';
const addition = '<h3 id="a-licenca-classclavis">Licença pelo ClassClavis e duração das sessões</h3><p>O ClassAuthor deve ser aberto pelo card do <b>ClassAtrium</b>. Conhecer ou digitar o endereço direto não concede acesso: sem licença vigente, aparece somente a portaria. Ao clicar no card, o ClassClavis emite uma concessão de uso único válida por até <b>5 minutos</b>, contados da emissão. O ClassAuthor a troca por uma sessão própria. Para o proprietário, ela é <b>permanente</b> e fica em <code>localStorage</code>; para as demais pessoas, vale até <b>8 horas</b> e fica somente na aba, em <code>sessionStorage</code>. Os cinco minutos servem somente para atravessar do Atrium até o Author e não representam a duração da licença.</p><p>Cada operação da API revalida a sessão no servidor. Se a licença for revogada, encerrada ou vencer, a próxima operação é bloqueada mesmo com a tela aberta. O <code>AULA_ACCESS_CODE</code> tem outra finalidade: permitir o uso das chaves de IA do servidor. Ele não é licença. Informar uma chave própria de IA também não contorna o ClassClavis. A explicação detalhada, incluindo quando cada contagem começa e o que acontece ao terminar, está no <a href="https://github.com/rgbittencourt/classauthor/blob/main/docs/ACESSO-CLASSCLAVIS.md" target="_blank" rel="noreferrer">manual de acesso e licença</a> e na <a href="https://github.com/rgbittencourt/classclavis/blob/main/docs/PRAZOS-E-VALIDADES.md" target="_blank" rel="noreferrer">tabela canônica de prazos</a>.</p>';
const compatibility = '<p><b>Integração licenciada do ClassAtelier:</b> as ações de figuras, slides, legendas e resumo de vídeo exigem uma sessão válida destinada ao próprio ClassAtelier, emitida pelo ClassClavis após a entrada pelo ClassAtrium. A origem permitida e o código de IA ou a chave própria continuam com suas finalidades específicas, mas não substituem a licença. A antiga exceção temporária foi removida na versão 1.24.0.</p>';
const accessScreenshot = '<p><img src="assets/classauthor-portaria.png" alt="Portaria publicada do ClassAuthor" style="max-width:100%;height:auto;border:1px solid #d7dce5;border-radius:12px"></p>';
const oldCompatibility = '<p><b>Compatibilidade temporária do ClassAtelier:</b> as ações de figuras, slides, legendas e resumo de vídeo já usadas pelo editor mantêm a política anterior de origem permitida mais código de IA ou chave própria. Elas não abrem o estúdio nem liberam as demais APIs. A exceção será removida quando o ClassAtelier receber sua sessão ClassClavis.</p>';
const oldCode = '<td><code>AULA_ACCESS_CODE</code></td><td>vazio (sem código)</td><td>Código de acesso pedido na entrada. Portão de uso, não é segredo forte.</td>';
const newCode = '<td><code>AULA_ACCESS_CODE</code></td><td>vazio (sem código)</td><td>Autoriza somente o uso das chaves de IA do servidor. Não é licença do Ecossistema e não substitui o ClassClavis.</td>';

for (const file of files) {
  let html = await readFile(file, "utf8");
  if (!html.includes("a-licenca-classclavis")) {
    if (!html.includes(anchor)) throw new Error(`Âncora de acesso ausente em ${file.pathname}`);
    html = html.replace(anchor, `${anchor}${addition}`);
  }
  if (html.includes(oldCompatibility)) html = html.replace(oldCompatibility, compatibility);
  else if (!html.includes("Integração licenciada do ClassAtelier")) html = html.replace(addition, `${addition}${compatibility}`);
  if (!html.includes("classauthor-portaria.png")) html = html.replace(compatibility, `${accessScreenshot}${compatibility}`);
  if (html.includes(oldCode)) html = html.replace(oldCode, newCode);
  await writeFile(file, html);
}
