# Plano — ClassAuthor

## Objetivo

Construir um planejador pedagógico assistido por IA que gere semanas completas, coerentes e editáveis no ClassAtelier, sem impor a mesma estrutura didática a todas as semanas. A experiência do estudante será exportada em `.aula.json`; o material de apoio ao professor será produzido separadamente em PDF.

## Decisões confirmadas

- Repositório separado: `rgbittencourt/classauthor`.
- Backend server-side com chave própria em ambiente seguro.
- Calendário por numeração ou por data real.
- Uma semana pode ter webprática ou não. Webpráticas são projetos independentes, podem receber um tema próprio e só entram na semana quando estiverem programadas.
- Recursos audiovisuais, imagens, diagramas e leituras devem aparecer misturados ao texto no ponto didático em que serão usados, e não como uma seção obrigatoriamente separada.
- O `.aula.json` contém somente a experiência do aluno e permanece compatível com o botão **Abrir** do ClassAtelier.
- O guia do professor fica fora do JSON do aluno e é exportado como PDF para leitura na tela.
- Os cálculos permanecem no código da aplicação, em perfil interno versionado, sem dependência de fonte externa.

## Arquitetura de produção

A aplicação usa frontend estático e backend serverless no mesmo domínio Vercel. Os arquivos estáticos vivem em `public/`; as funções dinâmicas vivem em `api/`; os módulos compartilhados vivem em `src/`. O frontend público do GitHub Pages continua funcionando em modo exemplo, sem IA e sem segredos.

Rotas dinâmicas:

- `GET /api/health` — estado do backend e dos provedores de pesquisa;
- `POST /api/assist-briefing` — completa campos vazios do briefing;
- `POST /api/generate` — gera semanas do aluno, guias do professor e projetos de webprática em estruturas separadas;
- `POST /api/teacher-pdf` — devolve o PDF do guia do professor;
- `POST /api/zip` — devolve o pacote com JSONs do aluno, planejamento geral, PDF do professor e projetos de webprática.

O frontend é servido sem cache compartilhado para o HTML mutável; APIs usam `no-store`. O ZIP e o PDF são respostas sob demanda e não são armazenados pelo servidor.

## Modelo pedagógico

A IA escolhe o arco didático adequado ao tema, aos objetivos, ao momento do curso e à carga disponível. Arcos possíveis incluem: descoberta conceitual, estudo de caso, oficina aplicada, análise de dados, debate orientado, revisão e síntese, ou uma combinação justificada. Não existe uma sequência obrigatória para todas as semanas.

### Padrão mínimo de conteúdo textual

Uma semana não é considerada pronta apenas porque contém blocos válidos ou recursos localizados. O gerador deve exigir título específico, abertura contextualizada, objetivos observáveis, pelo menos cinco seções de conteúdo com texto desenvolvido, síntese, conexão com a próxima semana e avaliação alinhada. A profundidade esperada é a de uma unidade didática completa: aproximadamente 2.200 palavras como piso ajustável pela carga, com seções substanciais e exemplos/contrapontos quando pertinentes. O resultado recebe métricas e alertas de qualidade e não deve ser enviado ao ClassAtelier se permanecer estruturalmente insuficiente.

O fluxo também inclui revisão antes da exportação: cada semana pode ser aberta em uma prévia de leitura, conferida pelo professor e regenerada individualmente com uma solicitação livre, sem refazer o curso inteiro. A regeneração preserva o briefing e os demais campos da semana, recalcula a carga e atualiza o Planejamento Geral.

Cada semana pode conter, quando fizer sentido:

- abertura e contextualização;
- diagnóstico inicial;
- explicação conceitual;
- exemplo ou estudo de caso;
- perguntas de checagem;
- recurso audiovisual, imagem, diagrama ou leitura inserido no ponto de uso;
- atividade guiada;
- webprática somente quando programada;
- avaliação formativa e/ou somativa;
- síntese e conexão com a próxima semana.

O gerador valida alinhamento entre objetivos, seções, atividades, evidências e avaliação. Também produz diferenciação essencial/padrão/aprofundamento, acessibilidade, revisão espiral e sugestões de ajuste quando a carga estimada ultrapassa a meta.

## Separação aluno/professor

`src/aula-schema.js` normaliza o documento do aluno e projeta a webprática apenas como uma orientação curta quando ela aparece na aula. `src/teacher-guide.js` normaliza o guia completo do professor, incluindo intenção didática, matriz de alinhamento, diagnóstico, mediação, equívocos comuns, diferenciação, acessibilidade, rubrica e checklist de qualidade.

O módulo `src/pdf.js` converte o guia em PDF legível na tela. O PDF geral contém a visão do curso, uma seção por semana, carga calculada e os projetos de webprática em anexos de planejamento. Nenhum `teacherGuide` ou pacote interno da webprática é inserido nos JSONs destinados ao ClassAtelier.

## Webpráticas independentes

Webpráticas são cadastradas como projetos separados. Cada projeto possui tema, problema, papel do estudante, pré-requisitos, preparação do professor, preparação do estudante, materiais, roteiro, etapas, produto, rubrica, prompts, plano B, acessibilidade, continuidade e arquivos auxiliares. O pacote fica em `webpraticas/` dentro do ZIP e não é confundido com uma semana comum.

## Recursos no ponto de uso

A IA deve indicar `sectionNumber`, `moment`, `objective`, `guidingQuestion` e `pedagogicalUse` para cada vídeo, imagem, diagrama ou leitura. O transformador de blocos insere esses recursos dentro do tópico/seção correspondente do ClassAtelier. Recursos globais sem seção explícita são inseridos após a primeira seção pertinente, nunca como uma lista isolada obrigatória.

## Contratos e exportação

Cada semana do aluno segue o contrato de blocos do ClassAtelier: `id`, `type`, `bg`, `pad` e `props`, usando somente tipos conhecidos. O JSON semanal contém conteúdo, objetivos do aluno, recursos contextualizados, atividades, avaliação, síntese e metadados de carga necessários ao planejamento, mas não contém o guia do professor.

O ZIP contém:

```text
semanas/semana-01-titulo.aula.json
semanas/semana-02-titulo.aula.json
planejamento-geral.json
professor/guia-do-professor.pdf
webpraticas/01-tema/guia-e-roteiro.md
webpraticas/01-tema/pacote.json
webpraticas/01-tema/arquivos/*
```

## Validação

A aplicação será validada por testes de contrato, separação aluno/professor, recursos incorporados, ausência de webprática quando não programada, geração de PDF, ZIP, fórmulas internas e sintaxe. O resultado do backend será inspecionado por código e smoke tests locais; a publicação Vercel será conferida somente após o push.

## Refinamento da prévia de teste — 26/11/2026

A pedido do usuário, a etapa Planejar passa a ser um percurso de 13 passos menores, agrupados em quatro momentos: o curso; escolhas pedagógicas; materiais da aula; conferência antes de gerar. Curso/turma e contexto de ensino ficam separados; objetivos/conteúdos, metodologia e perfil acadêmico ganham telas próprias; materiais cadastrados, referências/vídeos e imagens/diagramas ficam em passos distintos. A ordem é orientadora, não um bloqueio: qualquer passo pode ser revisitado, e o briefing completo continua disponível. O resumo final usa os campos reais, sem resultados simulados nem geração automática.

A camada de apresentação em `public/studio-ui.js` utiliza um módulo `public/studio-planning.js` para definir o percurso e agrupar os nós dos sete setores originais. Os controles, seus IDs, os eventos já registrados e os renderizadores de `public/app.js` continuam responsáveis pelos dados. Revisar, Exportar e Importar preservam seus controles e funções. A barra inferior com créditos de desenvolvimento e identificação institucional fica permanentemente visível no workspace, com espaço reservado para não cobrir controles; na capa, permanecem os créditos completos já existentes.

Todas as alterações oficiais continuam exclusivamente em `test/classauthor-ui-export-fixes`. A prévia WebDev e seus checkpoints permanecem isolados, sem publicação ou alteração do site principal. O teste e o veredito do usuário continuam pendentes.

### Quatro etapas subordinadas a Planejar

No refinamento seguinte, o usuário aprovou os nomes **O curso**, **Escolhas pedagógicas**, **Materiais da aula** e **Conferir e gerar**. Eles permanecem exatamente assim. As quatro etapas aparecem como uma lista vertical suspensa sob Planejar, não como faixa horizontal; ficam fechadas por padrão, inclusive ao abrir o workspace em Planejar. Só o clique explícito em Planejar as abre; selecionar uma subetapa mantém a lista disponível, e um clique fora ou a escolha de Revisar, Exportar ou Importar a fecha. Cliques em campos, etapas laterais ou atualizações dos resultados não podem abri-la. O resumo central mantém a ação de briefing completo e a altura da navegação continua reservada no workspace, assim como a altura dos créditos.

O usuário solicitou acrescentar **Importar** como quarta área superior, depois de Planejar, Revisar e Exportar. Essa área reutiliza os controles originais para restaurar backups do ClassAuthor e abrir semanas salvas, preservando seus IDs e handlers. Em seguida, pediu que a área lateral destacada de pasta, backups, recuperação e preferências também seja uma etapa superior. A quinta etapa, **Projeto**, reúne os mesmos nós e handlers de arquivos/recuperação e o botão **Meu estilo de escrita**; ao entrar nela, a seção de arquivos fica aberta para acesso imediato. Os quatro estágios do fluxo de autoria permanecem na ordem original, seguidos por Projeto.

### Barra institucional — 30/11/2026

Após aprovar a navegação, o usuário pediu ajustar a barra fixa inferior usando uma das duas referências anexadas e manifestou preferência pela mais larga, do ClassAcervo. O rodapé do workspace adota essa composição: azul-marinho, linha dourada superior, conjunto institucional IFSC/câmpus e conjunto de autoria com Prof. Rogério Bittencourt/INOVALAB centrados, separados por traço vertical, mais uma linha inferior de identificação do laboratório, link do GitHub, versão do ClassAuthor e compatibilidade com ClassAtelier. Reutilizar as marcas existentes; manter créditos completos, versão semântica e links funcionais. A altura do rodapé permanece medida por ResizeObserver e reservada no workspace; no celular, a composição compacta-se sem ocultar créditos nem cobrir os controles. A capa permanece inalterada. O trabalho continua exclusivo na branch externa de teste, sem publicação.

Na iteração seguinte, o usuário pediu experimentar a versão fina do ClassAtelier e acrescentou que ela deve aparecer desde a capa. Essa preferência substitui o rodapé largo: faixa azul-marinho de uma linha no desktop, linha dourada discreta, símbolos menores e créditos institucionais/de autoria lado a lado, versão e compatibilidade e acesso compacto ao GitHub. O nome completo do laboratório permanece acessível no texto de apoio e na descrição do INOVALAB. Em telas estreitas, os grupos podem quebrar em poucas linhas compactas, sem truncar os créditos. A barra fica fixa tanto na capa quanto nas cinco etapas; preservar o espaço abaixo da capa e o recálculo de altura do workspace. Nenhuma navegação ou funcionalidade muda; o rodapé largo anterior permanece recuperável no histórico.

Os créditos próprios do cartão da capa ficam ocultos visualmente para não repetir a mesma identificação acima da barra fixa. Seu conteúdo original permanece no HTML e no histórico; IFSC/câmpus, autoria, INOVALAB, laboratório, GitHub e versão seguem na barra. O nome completo do laboratório é disponibilizado na descrição do INOVALAB e aos leitores de tela. Os campos e ações de acesso da capa permanecem inalterados.

Em seguida, o usuário pediu que a barra fina ficasse um pouco maior e mais alta. Ajustar a altura mínima para 44 px no desktop, elevar ligeiramente texto e símbolos e manter o espaço inferior responsivo medido automaticamente, sem mudar os grupos, as etapas ou o caráter compacto.
