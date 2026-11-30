import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { buildFallbackLesson, normalizeCourseInput, normalizeLesson, normalizeWeeklyOutput, resourcePlanForWeek, weekCalendar, validateLesson } from "../src/aula-schema.js";
import { attachWorkloadToLessons, buildGeneralPlan, calculateCourseWorkload, calculateWeekWorkload } from "../src/calculations.js";
import { digitalContentMinutes, readingMinutes } from "../src/formula-profile.js";
import { createWeeksZip } from "../src/zip.js";
import { buildBriefingPrompt, buildWeekGenerationPrompt, compactBriefingInput } from "../src/ai.js";
import { applyCompositionInstruction, compositionPlanForWeek } from "../src/composition.js";
import { buildTeacherGuides } from "../src/teacher-guide.js";
import { createTeacherGuidePdf } from "../src/pdf.js";
import { toStudentLesson } from "../src/student-export.js";
import { buildCourseProgression } from "../src/curriculum.js";
import { measureLessonQuality, qualityTargets } from "../src/content-quality.js";
import { scopeGeneralPlan, scopeMediationMaterial } from "../src/mediation-scope.js";
import { assembleCourse } from "../src/course-assembly.js";

function hasBlock(lesson, type) {
  const visit = (blocks) => (blocks || []).some((block) => block.type === type || visit(block.props?.children));
  return visit(lesson.blocks);
}

function findBlock(blocks, type) {
  for (const block of blocks || []) {
    if (block.type === type) return block;
    const nested = findBlock(block.props?.children, type);
    if (nested) return nested;
  }
  return null;
}

test("Material de Mediação inicial não expõe semanas pendentes e cresce ao liberar semanas", () => {
  const weeks = [{ meta: { weekNumber: 1 } }, { meta: { weekNumber: 2 } }, { meta: { weekNumber: 3 } }];
  const guides = [{ weekNumber: 1 }, { weekNumber: 2 }, { weekNumber: 3 }];
  const initial = scopeMediationMaterial(weeks, guides, {});
  assert.deepEqual(initial.releasedIndexes, []);
  assert.equal(initial.releasedGuides.length, 0);
  const released = scopeMediationMaterial(weeks, guides, { 1: true });
  assert.deepEqual(released.releasedIndexes, [1]);
  assert.equal(released.releasedGuides[0].weekNumber, 2);
  const plan = scopeGeneralPlan({ course: { weeks: 3 }, weeks: [{ weekNumber: 1 }, { weekNumber: 2 }, { weekNumber: 3 }], progression: [{ weekNumber: 1 }, { weekNumber: 2 }, { weekNumber: 3 }] }, released.releasedIndexes, released.explicit);
  assert.deepEqual(plan.weeks.map((item) => item.weekNumber), [2]);
  assert.deepEqual(plan.progression.map((item) => item.weekNumber), [2]);
  assert.deepEqual(plan.mediationScope.releasedWeeks, [2]);
});

test("recalcula qualidade das semanas disponíveis sem fabricar as semanas pendentes", () => {
  const input = normalizeCourseInput({ title: "Curso parcial", weeks: 6, hoursPerWeek: 4, objectives: ["Analisar"] });
  const weeks = [buildFallbackLesson(input, 0), buildFallbackLesson(input, 1)];
  const result = assembleCourse(input, weeks, [], { allowPartial: true });
  assert.equal(result.partial, true);
  assert.equal(result.availableWeeks, 2);
  assert.equal(result.requestedWeeks, 6);
  assert.equal(result.weeks.length, 2);
  assert.equal(result.workload.weeks.length, 2);
  assert.equal(result.validation.weeks.length, 2);
  assert.equal(result.generalPlan.course.weeks, 6);
  assert.throws(() => assembleCourse(input, weeks), /exige 6 semanas/);
});

test("normaliza briefing com calendário real e webpráticas independentes", () => {
  const input = normalizeCourseInput({ title: "Cidades sustentáveis", weeks: "3", hoursPerWeek: "2.5", calendarMode: "calendar", startDate: "2026-10-05", objectives: "Analisar\nAplicar", imageLinks: "https://example.org/mapa.png", webPracticeEnabled: true, webPractices: [{ title: "Mapa do bairro", type: "Pesquisa orientada", moments: "Semana 2", objective: "Analisar" }, { title: "Debate", type: "Debate ou seminário", moments: "Semana 3", objective: "Avaliar" }], materials: [{ title: "Texto-base", type: "Texto-base", objective: "Preparar a análise", alignment: "Mobilidade urbana" }] });
  assert.equal(input.weeks, 3);
  assert.equal(input.hoursPerWeek, 2.5);
  assert.equal(input.startDate, "2026-10-05");
  assert.deepEqual(input.objectives, ["Analisar", "Aplicar"]);
  assert.equal(input.webPractice.enabled, true);
  assert.equal(input.webPractices.length, 2);
  assert.equal(input.materials[0].alignment, "Mobilidade urbana");
  assert.deepEqual(input.imageLinks, ["https://example.org/mapa.png"]);
  assert.deepEqual(weekCalendar(input, 1), { weekNumber: 2, label: "Semana 2 · 12/10/2026", startDate: "2026-10-12", endDate: "2026-10-18" });
});

test("normaliza metas de vídeos, artigos e leituras por semana", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 3, resourcePlan: { default: { videosPerWeek: 2, articlesPerWeek: 1, requiredReadingsPerWeek: 1, requiredReadingLevel: "essential" }, weeks: [{ weekNumber: 2, videosPerWeek: 0, articlesPerWeek: 3, requiredReadingsPerWeek: 2, requiredReadingLevel: "dense" }] } });
  assert.deepEqual(resourcePlanForWeek(input, 0), { weekNumber: 1, videosPerWeek: 2, articlesPerWeek: 1, requiredReadingsPerWeek: 1, requiredReadingLevel: "essential" });
  assert.deepEqual(resourcePlanForWeek(input, 1), { weekNumber: 2, videosPerWeek: 0, articlesPerWeek: 3, requiredReadingsPerWeek: 2, requiredReadingLevel: "dense" });
  assert.equal(resourcePlanForWeek(input, 2).videosPerWeek, 2);
});

test("normaliza composição ClassAtelier com padrão e exceção por semana", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 2, compositionPlan: { default: { rows: { citacao: { count: 1 }, accordion: { count: 1, itemsPerBlock: 4 }, flashcards: { count: 2, itemsPerBlock: 5 }, quiz: { count: 0 } } }, weeks: [{ weekNumber: 2, rows: { accordion: { count: 0 }, quiz: { count: 1, itemsPerBlock: 4 } } }] } });
  assert.equal(compositionPlanForWeek(input, 0).rows.accordion.count, 1);
  assert.equal(compositionPlanForWeek(input, 1).rows.accordion.count, 0);
  assert.equal(compositionPlanForWeek(input, 1).rows.quiz.count, 1);
  const lesson = normalizeLesson({ lessonPlan: { contentSections: [{ number: "1", title: "Conceito", body: "Texto desenvolvido." }, { number: "2", title: "Aplicação", body: "Exemplo aplicado." }], composition: [{ type: "citacao", sectionNumber: 1, quote: "Uma formulação ligada ao conceito.", author: "Autoria", source: "Fonte" }] } }, input, 0);
  assert.equal(lesson.lessonPlan.composition.entries.length, 8);
  assert.ok(hasBlock(lesson, "accordion"));
  assert.ok(hasBlock(lesson, "flashcards"));
  // Citação sem autor e obra reais não entra como citação (vira destaque): a fonte é obrigatória.
  assert.ok(!hasBlock(lesson, "citacao"));
  assert.ok(!JSON.stringify(lesson).includes("Síntese da seção"));
  assert.ok(buildWeekGenerationPrompt(input, 0).includes("COMPOSIÇÃO EDITORIAL DO CLASSATELIER"));
  assert.ok(buildWeekGenerationPrompt(input, 0).includes('"composition"'));
});

test("refação aplica pedido explícito de quiz à semana e ao bloco ClassAtelier", () => {
  const input = normalizeCourseInput({ title: "Curso com quiz", weeks: 1, compositionPlan: { default: { rows: { quiz: { count: 0, policy: "none" } } } } });
  const requested = applyCompositionInstruction(input, 0, "Acrescente 1 quiz formativo ao final da semana.");
  assert.equal(compositionPlanForWeek(requested, 0).rows.quiz.count, 1);
  const lesson = normalizeLesson({ lessonPlan: { contentSections: [{ number: "1", title: "Conceitos", body: "Texto desenvolvido." }] } }, requested, 0);
  assert.ok(hasBlock(lesson, "quiz"));
});

test("repara itens genéricos de composição com conteúdo específico da seção", () => {
  const input = normalizeCourseInput({ title: "Curso com composição", weeks: 1, compositionPlan: { default: { rows: { accordion: { count: 1, itemsPerBlock: 3 }, quiz: { count: 1, itemsPerBlock: 5 } } } } });
  const lesson = normalizeLesson({ lessonPlan: {
    contentSections: [{ number: "1", title: "Governança de dados", body: "A seção explica como decisões dependem de evidências e critérios." }],
    composition: [
      { type: "accordion", items: [{ title: "Item contextualizado", body: "Item contextualizado" }] },
      { type: "quiz", questions: [{ q: "Item contextualizado", options: [] }] }
    ]
  } }, input, 0);
  const topic = lesson.blocks.find((block) => block.type === "topic");
  const accordion = topic?.props?.children?.find((block) => block.type === "accordion");
  const quiz = topic?.props?.children?.find((block) => block.type === "quiz");
  assert.ok(accordion?.props?.items?.every((item) => !/Item contextualizado/i.test(item.title) && /Governança de dados/i.test(item.title)));
  assert.equal(quiz?.props?.questions?.length, 5);
  assert.ok(quiz?.props?.questions?.every((question) => !/Item contextualizado/i.test(question.q) && /Governança de dados/i.test(question.q)));
  // O quiz sai em Moodle XML e no JSON do ClassAuthor; o JSON do ClassAtelier não o leva.
  assert.equal(findBlock(toStudentLesson(lesson).blocks, "quiz"), null);
});

test("agenda webprática por data ou semana ocorre uma única vez", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 3, calendarMode: "calendar", startDate: "2026-10-05", webPracticeEnabled: true, webPractices: [{ title: "Por data", date: "2026-10-13" }, { title: "Por semana", weekNumber: 3 }, { title: "Sem agenda" }] });
  const lessons = [0, 1, 2].map((index) => buildFallbackLesson(input, index));
  const guides = buildTeacherGuides(input, lessons, []);
  assert.deepEqual(guides[0].webPracticeProjects, []);
  assert.deepEqual(guides[1].webPracticeProjects.map((practice) => practice.title), ["Por data"]);
  assert.deepEqual(guides[2].webPracticeProjects.map((practice) => practice.title), ["Por semana"]);
  assert.deepEqual(lessons.map((lesson) => lesson.lessonPlan.webPractices), [[], [], []]);
});

test("guia preserva todas as webpráticas agendadas quando a IA detalha apenas uma", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 1, webPracticeEnabled: true, webPractices: [{ id: "p1", title: "Laboratório 1", weekNumber: 1, objective: "Objetivo 1" }, { id: "p2", title: "Laboratório 2", weekNumber: 1, objective: "Objetivo 2" }] });
  const lesson = buildFallbackLesson(input, 0);
  const guides = buildTeacherGuides(input, [lesson], [{ webPracticeProjects: [{ id: "p1", title: "Laboratório 1", objective: "Projeto detalhado pela IA", product: "Evidência 1", steps: [{ title: "Executar", minutes: 30, instructions: "Faça", evidence: "Arquivo" }], fallbackPlan: "Plano B" }] }]);
  assert.deepEqual(guides[0].webPracticeProjects.map((practice) => practice.id), ["p1", "p2"]);
  assert.equal(guides[0].webPracticeProjects[0].objective, "Projeto detalhado pela IA");
});

test("prompt do assistente exige práticas distintas, materiais alinhados e fontes sem URLs inventadas", () => {
  const prompt = buildBriefingPrompt(normalizeCourseInput({ title: "Curso", webPracticeEnabled: true, webPractices: [{ id: "p1" }, { id: "p2" }] }), ["webPractices[0].title", "webPractices[1].title", "materials"]);
  assert.match(prompt, /webpráticas.*distintas/i);
  assert.match(prompt, /cada item de webPractices pelo índice/i);
  assert.match(prompt, /mesmo item\/id/i);
  assert.match(prompt, /retorne exatamente 2 webprática/i);
  assert.match(prompt, /títulos automáticos.*placeholders/i);
  assert.match(prompt, /materiais de apoio/i);
  assert.match(prompt, /não invente URLs/i);
});

test("prompt do assistente compacta briefings extensos sem enviar configurações irrelevantes", () => {
  const input = normalizeCourseInput({
    title: "Curso extenso",
    weeks: 12,
    hoursPerWeek: 20,
    objectives: Array.from({ length: 12 }, (_, index) => `Objetivo ${index + 1} sobre análise, aplicação e avaliação em contexto profissional.`),
    content: "Conteúdo-base repetido para teste. ".repeat(1800),
    webPracticeEnabled: true,
    webPractices: Array.from({ length: 6 }, (_, index) => ({ id: `p${index + 1}`, title: `Prática ${index + 1}`, weekNumber: index + 1, context: "Contexto extenso. ".repeat(120), instructions: "Instruções extensas. ".repeat(120), materials: Array.from({ length: 20 }, (_, item) => `Material ${item + 1}`) })),
    materials: Array.from({ length: 30 }, (_, index) => ({ title: `Material ${index + 1}`, description: "Descrição extensa. ".repeat(40) })),
    references: Array.from({ length: 30 }, (_, index) => `Referência ${index + 1} ${"detalhe ".repeat(30)}`),
    videoSearchSuggestions: Array.from({ length: 20 }, (_, index) => `vídeo ${index + 1}`),
    imageSearchSuggestions: Array.from({ length: 20 }, (_, index) => `imagem ${index + 1}`),
    formulaConfig: { internalPrivateCalculation: "não deve entrar no prompt" },
    compositionPlan: { default: { rows: { quiz: { count: 3 }, accordion: { count: 4 } } } }
  });
  const missingFields = ["audience", "content", "webPractices[0].title", "materials", "references", "videoSearchSuggestions", "imageSearchSuggestions"];
  const compact = compactBriefingInput(input, missingFields);
  const prompt = buildBriefingPrompt(input, missingFields);
  assert.ok(JSON.stringify(compact).length < 24000);
  assert.ok(prompt.length < 32000);
  assert.doesNotMatch(prompt, /internalPrivateCalculation/);
  assert.doesNotMatch(prompt, /compositionPlan/);
  assert.match(prompt, /Contexto essencial do briefing atual/);
});

test("prompt semanal exige unidade didática completa antes do cálculo de tempo", () => {
  const input = normalizeCourseInput({ title: "Tecnologias para Gestão Educacional", weeks: 6, hoursPerWeek: 10, objectives: ["Analisar políticas públicas"] });
  const prompt = buildWeekGenerationPrompt(input, 4);
  assert.match(prompt, /uma semana de material didático/i);
  assert.match(prompt, /lessonPlan/i);
  assert.match(prompt, /contentSections com pelo menos/i);
  assert.match(prompt, /timePlan com targetMinutes 0/i);
  assert.match(prompt, /nunca invente URLs/i);
  assert.match(prompt, /teacherGuide/i);
  assert.match(prompt, /MAPA LONGITUDINAL OBRIGATÓRIO/i);
  assert.match(prompt, /REQUISITOS DE RECURSOS DESTA SEMANA/i);
  assert.match(prompt, /bridgeParagraph/i);
  assert.match(prompt, /ponto exato/i);
  assert.match(prompt, /Ferramentas e Dashboards/i);
  assert.match(prompt, /Não começar por uma lista de softwares/i);
});

test("meta de 3.000 palavras vira piso textual com orçamento por seção", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 1, academicProfile: { targetWords: 3000, minimumSections: 6 } });
  const target = qualityTargets(input);
  const prompt = buildWeekGenerationPrompt(input, 0);
  assert.equal(target.minimumWords, 3000);
  assert.equal(target.requiredSectionCount, 7);
  assert.match(prompt, /pelo menos 3000 palavras úteis/i);
  assert.match(prompt, /aproximadamente 377 palavras/i);
  assert.match(prompt, /não entregue uma versão aproximada ou resumida/i);
});

test("mapa longitudinal distribui o curso de gestão educacional sem repetir a mesma semana", () => {
  const input = normalizeCourseInput({ title: "Tecnologias para Gestão Educacional", weeks: 6, objectives: ["Analisar fundamentos", "Avaliar políticas", "Comparar sistemas", "Interpretar dados", "Explorar ferramentas", "Planejar inovação"] });
  const progression = buildCourseProgression(input);
  assert.equal(progression.weeks.length, 6);
  assert.equal(new Set(progression.weeks.map((week) => week.theme)).size, 6);
  assert.equal(new Set(progression.weeks.map((week) => week.arc)).size >= 4, true);
  assert.match(progression.weeks[1].theme, /Governo Digital/i);
  assert.match(progression.weeks[2].theme, /SIGE|SIGAA|SUAP/i);
  assert.match(progression.weeks[3].theme, /Learning Analytics/i);
  assert.match(progression.weeks[4].theme, /Dashboard/i);
  assert.match(progression.weeks[5].theme, /Vibe Coding/i);
});

test("qualidade detecta repetição de tema ou objetivo entre semanas", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 2, objectives: ["Analisar o tema"] });
  const lesson = { lessonPlan: { theme: "Fundamentos do tema", learningObjectives: ["Analisar o tema"] } };
  const quality = measureLessonQuality(lesson, input, { peerLessons: [{ lessonPlan: { theme: "Fundamentos do tema", learningObjectives: ["Analisar o tema"] } }] });
  assert.equal(quality.repetition.detected, true);
  assert.equal(quality.checks.repetitionFree, false);
  assert.match(quality.issues.join(" "), /repetição longitudinal/i);
});

test("aula longa fica em revisão, não insuficiente, quando faltam metadados acadêmicos", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 1, academicProfile: { targetWords: 2800, minimumReferences: 4, primarySourcesRequired: 1 } });
  const body = Array.from({ length: 420 }, (_, index) => `explicação didática ${index + 1}`).join(" ");
  const lesson = normalizeLesson({
    theme: "Análise aplicada do tema",
    welcome: Array.from({ length: 100 }, () => "contexto").join(" "),
    learningObjectives: ["Explicar conceitos", "Comparar perspectivas", "Aplicar critérios", "Avaliar evidências"],
    contentSections: Array.from({ length: 7 }, (_, index) => ({ number: String(index + 1), title: `Seção desenvolvida ${index + 1}`, body })),
    synthesis: Array.from({ length: 110 }, () => "síntese").join(" "),
    nextWeekConnection: Array.from({ length: 70 }, () => "continuidade").join(" "),
    activities: [{ id: "activity-1", title: "Aplicação", instructions: "Produza uma análise.", evidence: "Análise escrita" }],
    formativeChecks: [{ prompt: "Explique o conceito.", feedback: "Revise a seção." }],
    assessment: { questions: Array.from({ length: 4 }, (_, index) => ({ q: `Questão ${index + 1}`, options: ["A", "B"], answer: 0, explanation: "Feedback" })) }
  }, input, 0);
  assert.equal(lesson.lessonPlan.contentSections.length, 7);
  assert.ok(lesson.contentQuality.wordCount >= 2800);
  assert.notEqual(lesson.contentQuality.status, "insufficient");
});

test("normaliza aula rica sem perder recursos, avaliação e metadados", () => {
  const input = normalizeCourseInput({ title: "Dados educacionais", weeks: 1, hoursPerWeek: 10, objectives: ["Analisar indicadores"] });
  const lesson = normalizeLesson({
    lessonPlan: {
      theme: "Indicadores e decisões",
      welcome: "Uma abertura contextualizada.",
      learningObjectives: ["Analisar indicadores"],
      contentSections: [{ number: "1", title: "Base conceitual", body: "Texto desenvolvido", reflection: { question: "O que muda no seu contexto?" }, resources: [{ type: "artigo", title: "Leitura extra", searchQuery: "indicadores educação artigo", required: false }] }],
      resources: { videos: [{ title: "Vídeo conferido", href: "https://youtu.be/dQw4w9WgXcQ", verificationStatus: "provided-needs-review" }], images: [{ title: "Diagrama selecionado", href: "https://upload.wikimedia.org/example.png", provider: "wikimedia-commons", sourcePage: "https://commons.wikimedia.org/wiki/File:Example.png", license: "CC BY-SA", altText: "Diagrama do fluxo" }] },
      resourceResearch: { status: "ai-selected", alternatives: [{ candidateId: "commons:1" }] },
      assessment: { questions: [{ q: "O que é um indicador?", options: ["A", "B", "C", "D"], answer: 1, explanation: "Explicação." }] }
    },
    blocks: [{ type: "hero", props: { eyebrow: "Semana 1", title: "Indicadores", lead: "Começo" } }]
  }, input, 0);
  assert.equal(lesson.lessonPlan.contentSections[0].reflection.question, "O que muda no seu contexto?");
  assert.equal(lesson.lessonPlan.resources.videos[0].href, "https://youtu.be/dQw4w9WgXcQ");
  assert.equal(lesson.lessonPlan.resources.images[0].provider, "wikimedia-commons");
  assert.equal(lesson.lessonPlan.resources.images[0].sourcePage, "https://commons.wikimedia.org/wiki/File:Example.png");
  assert.equal(lesson.lessonPlan.resourceResearch.status, "ai-selected");
  assert.equal(lesson.lessonPlan.assessment.questions.length, 1);
  assert.equal(validateLesson(lesson), true);
});

test("posiciona vídeo raiz depois do texto da seção indicada", () => {
  const input = normalizeCourseInput({ title: "Sistemas educacionais", weeks: 1, hoursPerWeek: 4 });
  const lesson = normalizeLesson({
    lessonPlan: {
      theme: "Sistemas e fluxos de informação",
      learningObjectives: ["Analisar sistemas"],
      contentSections: [
        { number: "1", title: "Problema", body: "Texto da primeira seção." },
        { number: "2", title: "Arquitetura", body: "Texto da seção em que o vídeo será usado." },
        { number: "3", title: "Aplicação", body: "Texto da terceira seção." }
      ],
      resources: { videos: [{ id: "video-arquitetura", title: "Vídeo de arquitetura", href: "https://youtu.be/dQw4w9WgXcQ", sectionNumber: 2, bridgeParagraph: "Observe no vídeo como a arquitetura organiza os fluxos apresentados nesta seção." }] }
    },
    blocks: [
      { type: "hero", props: { title: "Sistemas", lead: "Analisar sistemas" } },
      { type: "destaque", props: { title: "Objetivos de aprendizagem", body: "Analisar sistemas" } },
      { type: "prose", props: { body: "Abertura" } },
      { type: "topic", props: { children: [
        { type: "titulo", props: { text: "1 Problema", level: "h2" } },
        { type: "prose", props: { body: "Texto da primeira seção." } },
        { type: "titulo", props: { text: "2 Arquitetura", level: "h2" } },
        { type: "prose", props: { body: "Texto da seção em que o vídeo será usado." } },
        { type: "titulo", props: { text: "3 Aplicação", level: "h2" } },
        { type: "prose", props: { body: "Texto da terceira seção." } },
        { type: "video", props: { resourceId: "video-arquitetura", id: "dQw4w9WgXcQ", title: "Vídeo de arquitetura" } }
      ] } },
    ]
  }, input, 0);
  const topic = lesson.blocks.find((block) => block.type === "topic");
  const children = topic.props.children;
  const sectionTwo = children.findIndex((block) => block.props?.text === "2 Arquitetura");
  const sectionThree = children.findIndex((block) => block.props?.text === "3 Aplicação");
  const videoBlock = children.findIndex((block) => block.type === "video" && block.props?.id === "dQw4w9WgXcQ");
  assert.ok(sectionTwo >= 0 && sectionThree > sectionTwo);
  assert.ok(videoBlock > sectionTwo && videoBlock < sectionThree);
  assert.ok(children.some((block) => block.type === "prose" && block.props?.resourceId === "video-arquitetura" && /Observe no vídeo/.test(block.props.body)));
});

test("fallback gera uma aula válida para cada semana", () => {
  const input = normalizeCourseInput({ title: "História da ciência", weeks: 2, hoursPerWeek: 4, objectives: ["Comparar teorias"], webPracticeEnabled: true, practiceInstructions: "Faça uma pesquisa orientada.", videoLinks: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
  const weeks = normalizeWeeklyOutput({ weeks: [buildFallbackLesson(input, 0), buildFallbackLesson(input, 1)] }, input);
  assert.equal(weeks.length, 2);
  assert.equal(validateLesson(weeks[0]), true);
  assert.ok(weeks[0].lessonPlan.contentSections.length >= 1);
  assert.ok(weeks[0].blocks.some((block) => block.type === "hero"));
  assert.ok(hasBlock(weeks[0], "destaque"));
  assert.ok(weeks[0].blocks.some((block) => block.type === "topic" && block.props.children.some((child) => child.type === "video" && child.props?.id === "dQw4w9WgXcQ")));
  assert.ok(weeks[0].lessonPlan.didacticArc.id);
});

test("fallback conserva links de vídeos externos no material exportado ao estudante", () => {
  const href = "https://vimeo.com/123456789";
  const input = normalizeCourseInput({ title: "História da ciência", weeks: 1, hoursPerWeek: 4, objectives: ["Comparar teorias"], videoLinks: href });
  const lesson = buildFallbackLesson(input, 0);
  const exported = toStudentLesson(lesson);
  const visit = (blocks) => (blocks || []).flatMap((block) => [block, ...visit(block.props?.children)]);
  const studentBlocks = visit(exported.blocks);
  const linkSurvives = studentBlocks.some((block) => block.type === "destaque" && String(block.props?.body || "").includes(`href="${href}"`))
    || studentBlocks.some((block) => block.type === "materiais" && block.props?.items?.some((item) => item.href === href));

  assert.ok(linkSurvives, "o link externo deve continuar acessível, como callout ou material");
  assert.equal(studentBlocks.some((block) => block.type === "video"), false, "Vimeo não deve virar bloco nativo exclusivo do YouTube");
});

test("exportação ao estudante remove materiais sem URL HTTP(S) e mantém links externos válidos", () => {
  const exported = toStudentLesson({
    meta: { title: "Semana segura", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [{ type: "materiais", props: { items: [
      { type: "video", title: "URL insegura", href: "javascript:alert(1)" },
      { type: "video", title: "Vídeo externo", href: "https://vimeo.com/123456789" }
    ] } }]
  });
  const materials = exported.blocks.find((block) => block.type === "materiais");
  const serialized = JSON.stringify(exported);

  assert.deepEqual(materials.props.items.map((item) => item.href), ["https://vimeo.com/123456789"]);
  assert.doesNotMatch(serialized, /javascript\s*:/i);
});

test("callouts aceitam somente URLs HTTP(S) e não permitem injeção de atributos", () => {
  const input = normalizeCourseInput({ title: "História da ciência", weeks: 1, hoursPerWeek: 4, objectives: ["Comparar teorias"] });
  const lesson = normalizeLesson({
    lessonPlan: {
      writer: "prose",
      theme: "Semana segura",
      learningObjectives: ["Comparar teorias"],
      contentSections: [{ number: "1", title: "Recursos", body: "Texto de contexto." }],
      resources: { videos: [
        { id: "unsafe-scheme", title: "URL insegura", href: "javascript:alert(1)", sectionNumber: "1" },
        { id: "quoted-url", title: "Vídeo \"externo\" e 'seguro'", href: "https://example.test/\" onclick=\"alert(1)", sectionNumber: "1" }
      ] },
      assessment: { questions: [] }
    }
  }, input, 0);
  const exported = toStudentLesson(lesson);
  const serialized = JSON.stringify(exported);
  const topic = findBlock(exported.blocks, "topic");
  const callout = topic?.props?.children?.find((block) => block.type === "destaque" && block.props?.title === "🔎 Veja mais aqui");

  assert.ok(callout);
  assert.match(callout.props.body, /<a href="https:\/\/example\.test\/%22%20onclick=%22alert\(1\)" target="_blank" rel="noopener">/);
  assert.match(callout.props.body, /Vídeo &quot;externo&quot; e &#39;seguro&#39;/);
  assert.doesNotMatch(serialized, /javascript\s*:/i);
  assert.doesNotMatch(serialized, /\bonclick\s*=/i);
  assert.match(serialized, /https:\/\/example\.test\/%22%20onclick=%22alert\(1\)/);
});

test("callouts preservam o fragmento funcional do link depois de remover rastreadores", () => {
  const input = normalizeCourseInput({ title: "História da ciência", weeks: 1, hoursPerWeek: 4, objectives: ["Comparar teorias"] });
  const lesson = normalizeLesson({
    lessonPlan: {
      writer: "prose", theme: "Recursos", learningObjectives: ["Comparar teorias"],
      contentSections: [{ number: "1", title: "Leitura", body: "Texto de contexto." }],
      resources: { videos: [{ id: "fragment-link", title: "Vídeo com capítulo", href: "https://vimeo.com/123456789?utm_source=class#t=47", sectionNumber: "1" }] },
      assessment: { questions: [] }
    }
  }, input, 0);
  const exported = toStudentLesson(lesson);
  const topic = findBlock(exported.blocks, "topic");
  const callout = topic?.props?.children?.find((block) => block.type === "destaque" && block.props?.title === "🔎 Veja mais aqui");

  assert.ok(callout);
  assert.match(callout.props.body, /href="https:\/\/vimeo\.com\/123456789#t=47"/);
  assert.doesNotMatch(JSON.stringify(exported), /utm_source/);
});

test("exportação sanitiza HTML legado e canonicaliza links de referências e bodies", () => {
  const exported = toStudentLesson({
    meta: { title: "Semana legada", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: {
      theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] },
      references: [
        { citation: "Fonte insegura", href: "javascript:alert(1)" },
        { citation: "Fonte segura", href: "https://doi.org/10.1234/seguro" }
      ]
    },
    blocks: [
      { type: "destaque", props: { body: '<p onclick="alert(1)">Texto <strong>importante</strong></p><a href="javascript:alert(1)" onmouseover="alert(1)">link removido</a><a href="https://example.org/leitura">Abrir leitura</a><script>alert(2)</script>' } },
      { type: "referencias", props: { items: [
        { href: "javascript:alert(1)", html: '<a href="javascript:alert(1)" onclick="alert(1)">Fonte insegura</a><script>alert(3)</script>' },
        { href: "https://doi.org/10.1234/seguro", html: '<em>Fonte segura</em> <a href="https://doi.org/10.1234/seguro" onclick="alert(1)">Abrir DOI</a>' }
      ] } }
    ]
  });
  const serialized = JSON.stringify(exported);
  const callout = findBlock(exported.blocks, "destaque");
  const references = findBlock(exported.blocks, "referencias");

  assert.match(callout.props.body, /<p>Texto <strong>importante<\/strong><\/p>/);
  assert.match(callout.props.body, /<a href="https:\/\/example\.org\/leitura" target="_blank" rel="noopener">Abrir leitura<\/a>/);
  assert.doesNotMatch(serialized, /javascript\s*:|<script|\bon(?:click|mouseover)\s*=/i);
  assert.match(references.props.items.join(" "), /<em>Fonte segura<\/em>/);
  assert.match(references.props.items.join(" "), /href="https:\/\/doi\.org\/10\.1234\/seguro"/);
  assert.ok(exported.lessonPlan.references.every((reference) => !reference.href || /^https?:\/\//i.test(reference.href)));
});

test("exportação mantém imagens seguras, áudio e externalembed HTTP(S), removendo esquemas perigosos", () => {
  const safeSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#3168cf"/></svg>';
  const badSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script></svg>';
  const svgUri = `data:image/svg+xml;base64,${Buffer.from(safeSvg).toString("base64")}`;
  const badSvgUri = `data:image/svg+xml;base64,${Buffer.from(badSvg).toString("base64")}`;
  const pngUri = "data:image/png;base64,iVBORw0KGgo=";
  const spotifyId = "4uLU6hMCjMI75M1A2tKUQC";
  const exported = toStudentLesson({
    meta: { title: "Mídia segura", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [
      { type: "imagem", props: { src: "javascript:alert(1)", caption: "Imagem insegura" } },
      { type: "imagem", props: { src: svgUri, caption: "Figura SVG" } },
      { type: "imagem", props: { src: pngUri, caption: "Figura PNG" } },
      { type: "imagem", props: { src: badSvgUri, caption: "SVG ativo" } },
      { type: "audio", props: { src: "javascript:alert(1)", caption: "Áudio inseguro" } },
      { type: "audio", props: { src: "https://media.example/audio.mp3", caption: "Áudio seguro" } },
      { type: "audio", props: { spotify: `spotify:track:${spotifyId}`, caption: "Faixa Spotify URI" } },
      { type: "audio", props: { spotify: `https://open.spotify.com/embed/track/${spotifyId}?si=share#lyrics`, caption: "Faixa Spotify HTTPS" } },
      { type: "audio", props: { spotify: `https://evil.example/track/${spotifyId}`, caption: "Host que não é Spotify" } },
      { type: "audio", props: { spotify: `http://open.spotify.com/track/${spotifyId}`, caption: "Spotify sem HTTPS" } },
      { type: "audio", props: { spotify: "spotify:track:1234567890ABCDEF", caption: "URI Spotify malformada" } },
      { type: "video", props: { id: "dQw4w9WgXcQ", transcriptUrl: "javascript:alert(1)" } },
      { type: "video", props: { id: "M7lc1UVf-VE", transcriptUrl: "https://media.example/captions.vtt" } },
      { type: "externalembed", props: { embed: '<iframe src="javascript:alert(1)" onload="alert(1)"></iframe>' } },
      { type: "externalembed", props: { embed: '<iframe src="https://player.example/embed/123" title="Player" onload="alert(1)" allow="camera"></iframe>' } },
      { type: "externalembed", props: { embed: "https://player.example/embed/456" } },
      { type: "externalembed", props: { src: "https://classauthor.example/embed/same-origin#chapter" } },
      { type: "externalembed", props: { href: "https://player.example/embed/from-href" } }
    ]
  });
  const images = exported.blocks.filter((block) => block.type === "imagem");
  const audio = exported.blocks.filter((block) => block.type === "audio");
  const videos = exported.blocks.filter((block) => block.type === "video");
  const embeds = exported.blocks.filter((block) => block.type === "externalembed");
  const serialized = JSON.stringify(exported);

  assert.deepEqual(images.map((block) => block.props.src), [svgUri, pngUri]);
  assert.deepEqual(audio.map((block) => block.props.src || block.props.spotify), ["https://media.example/audio.mp3", `spotify:track:${spotifyId}`, `https://open.spotify.com/embed/track/${spotifyId}#lyrics`]);
  assert.deepEqual(videos.map((block) => block.props.transcriptUrl), ["", "https://media.example/captions.vtt"]);
  assert.equal(embeds.length, 4);
  assert.match(embeds[0].props.embed, /<iframe src="https:\/\/player\.example\/embed\/123" title="Player" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-forms allow-presentation" allowfullscreen><\/iframe>/);
  assert.match(embeds[1].props.embed, /<iframe src="https:\/\/player\.example\/embed\/456"/);
  assert.match(embeds[2].props.embed, /src="https:\/\/classauthor\.example\/embed\/same-origin#chapter"/);
  assert.match(embeds[3].props.embed, /src="https:\/\/player\.example\/embed\/from-href"/);
  assert.ok(embeds.every((block) => /sandbox="allow-scripts allow-forms allow-presentation"/.test(block.props.embed)));
  assert.ok(embeds.every((block) => !block.props.src && !block.props.href && !block.props.url && !block.props.link));
  assert.doesNotMatch(serialized, /allow-same-origin/i);
  assert.doesNotMatch(serialized, /javascript\s*:|\bonload\s*=|\ballow\s*=/i);
});

test("exportação sanitiza recursivamente cada texto e URL aninhados do lessonPlan", () => {
  const exported = toStudentLesson({
    meta: { title: "Plano seguro", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: {
      theme: "Tema",
      contentSections: [{
        number: "1", title: "Conceito <img src=x onerror=alert(1)>",
        body: '<p onclick="alert(2)">Corpo <strong>preservado</strong><script>alert(3)</script></p>',
        subsections: [{ title: "Subseção", body: '<a href="javascript:alert(4)" onmouseover="alert(4)">link inseguro</a><a href="https://example.org/leitura#parte-2">link seguro</a>' }],
        caseStudy: { title: "Caso", context: "Contexto <svg onload=alert(5)>", data: "Dados", questions: ["Questão <script>alert(6)</script>"] },
        reflection: { question: "Reflexão <iframe src=\"https://example.org\">ativa</iframe>", body: '<div onfocus="alert(7)">Texto reflexivo</div>' },
        keyTerms: ["<strong>Termo</strong>"]
      }],
      activities: [{ title: "Atividade", instructions: '<p onmouseover="alert(8)">Instruções</p>', evidence: "Evidência", criteria: ["<img src=x onerror=alert(9)>Critério"] }],
      diagnostic: { type: "Entrada", prompt: '<a href="javascript:alert(10)">Pergunta</a>', detail: { href: "javascript:alert(11)", text: "Diagnóstico" } },
      selfAssessment: { prompts: ["<script>alert(12)</script>Autoavaliação"], nested: { url: "javascript:alert(13)" } }
    },
    blocks: []
  });
  const plan = exported.lessonPlan;
  const serialized = JSON.stringify(plan);

  assert.equal(plan.contentSections[0].body, "<p>Corpo <strong>preservado</strong></p>");
  assert.match(plan.contentSections[0].subsections[0].body, /href="https:\/\/example\.org\/leitura#parte-2"/);
  assert.equal(plan.diagnostic.detail.href, undefined);
  assert.equal(plan.selfAssessment.nested.url, undefined);
  assert.doesNotMatch(serialized, /javascript\s*:|<script|<svg|<iframe|\bon(?:error|mouseover|focus|click)\s*=/i);
});

test("exportação sanitiza summary, transcript e cues de vídeo e preserva URLs seguras com fragmentos", () => {
  const exported = toStudentLesson({
    meta: { title: "Vídeo seguro", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [] },
    blocks: [{ type: "video", props: {
      id: "dQw4w9WgXcQ",
      summaryMd: '# Resumo\n[Link seguro](https://example.org/resumo#secao-2) [Link inseguro](javascript:alert(1))<script>alert(2)</script>',
      transcript: '<p onclick="alert(3)">Legenda <a href="javascript:alert(4)">insegura</a><a href="https://example.org/transcricao#t=12">segura</a><script>alert(5)</script></p>',
      transcriptUrl: "https://example.org/transcricao.vtt#cue=12",
      transcriptCues: [
        { start: "00:00", text: '<img src=x onerror="alert(6)">Início', href: "https://example.org/cue#cue-1", url: "javascript:alert(7)" },
        "<script>alert(8)</script>Fim"
      ]
    } }]
  });
  const video = exported.blocks.find((block) => block.type === "video");
  const serialized = JSON.stringify(video);

  assert.match(video.props.summaryMd, /\[Link seguro\]\(https:\/\/example\.org\/resumo#secao-2\)/);
  assert.match(video.props.transcript, /href="https:\/\/example\.org\/transcricao#t=12"/);
  assert.equal(video.props.transcriptUrl, "https://example.org/transcricao.vtt#cue=12");
  assert.equal(video.props.transcriptCues[0].href, "https://example.org/cue#cue-1");
  assert.equal(video.props.transcriptCues[0].url, undefined);
  assert.equal(video.props.transcriptCues[1], "Fim");
  assert.doesNotMatch(serialized, /javascript\s*:|<script|\bon(?:error|click)\s*=/i);
});

test("JSON do aluno não carrega webprática e o guia preserva o projeto separado", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 1, hoursPerWeek: 2, objectives: ["Aplicar"], webPracticeEnabled: true, webPractices: [{ title: "Projeto aplicado", weekNumber: 1, objective: "Produzir evidência", teacherPreparation: ["Preparar dados"], artifacts: [{ filename: "modelo.md", content: "modelo" }] }] });
  const lesson = buildFallbackLesson(input, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(lesson, "teacherGuide"), false);
  assert.deepEqual(lesson.lessonPlan.webPractices, []);
  const guides = buildTeacherGuides(input, [lesson], []);
  assert.equal(guides[0].webPracticeProjects[0].artifacts.length, 1);
});

test("exportação do ClassAtelier remove mediação, alinhamento, tempo e curadoria interna", () => {
  const input = normalizeCourseInput({ title: "Curso de exportação", weeks: 1, hoursPerWeek: 4, objectives: ["Analisar"] });
  const lesson = normalizeLesson({
    lessonPlan: {
      theme: "Semana de exportação",
      welcome: "Abertura para o estudante.",
      learningObjectives: ["Analisar"],
      contentSections: [{ number: "1", title: "Conceito", body: "Texto do estudante.", resources: [{ id: "video-1", title: "Vídeo", bridgeParagraph: "Ligação interna do professor." }] }],
      resources: { videos: [{ id: "video-1", title: "Vídeo", href: "https://youtu.be/dQw4w9WgXcQ", bridgeParagraph: "Ligação interna do professor.", pedagogicalUse: "Uso interno", sectionNumber: 1 }] },
      alignmentMatrix: [{ objective: "Analisar", evidence: "Registro" }],
      timePlan: { items: [{ title: "Texto-base", minutes: 60 }], workloadAdjustment: { suggestions: [{ title: "Ajuste interno" }] } }
    },
    blocks: [
      { type: "hero", props: { title: "Semana", lead: "Analisar" } },
      { type: "destaque", props: { title: "Objetivos", body: "Analisar" } },
      { type: "topic", props: { children: [
        { type: "titulo", props: { text: "1 Conceito" } },
        { type: "prose", props: { resourceId: "video-1", body: "Ligação interna do professor.", inlineVideo: { id: "dQw4w9WgXcQ", title: "Vídeo", caption: "Vídeo para a aula", credit: "Canal de origem" } } }
      ] } }
    ]
  }, input, 0);
  const exported = toStudentLesson({ ...lesson, teacherGuide: { mediationMessages: { whatsapp: [{ text: "não exportar" }] } } });
  const serialized = JSON.stringify(exported);
  assert.doesNotMatch(serialized, /teacherGuide|mediationMessages|alignmentMatrix|timePlan|workloadAdjustment|bridgeParagraph|pedagogicalUse|Ligação interna do professor/);
  assert.match(serialized, /dQw4w9WgXcQ/);
  const topic = exported.blocks.find((block) => block.type === "topic");
  const videoBlock = topic?.props?.children?.find((block) => block.type === "video" && block.props?.id === "dQw4w9WgXcQ");
  assert.ok(topic);
  assert.ok(videoBlock);
  assert.equal(videoBlock.props.caption, "Vídeo para a aula");
  assert.equal(videoBlock.props.credit, "Canal de origem");
  assert.equal(topic.props.children.some((block) => block.props?.inlineVideo), false);
});

test("vídeo inline legado sem resourceId preserva a explicação do estudante ao virar bloco nativo", () => {
  const exported = toStudentLesson({
    meta: { title: "Semana legada", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [{ id: "topic-legacy", type: "topic", props: { children: [
      { id: "legacy-prose-video", type: "prose", props: { body: "<p>Compare a explicação com o exemplo mostrado no vídeo.</p>", inlineVideo: { id: "dQw4w9WgXcQ", title: "Exemplo em vídeo" } } }
    ] } }]
  });
  const children = exported.blocks.find((block) => block.type === "topic")?.props?.children || [];

  assert.equal(children.length, 2);
  assert.equal(children[0].type, "prose");
  assert.equal(children[0].props.body, "<p>Compare a explicação com o exemplo mostrado no vídeo.</p>");
  assert.equal(children[1].type, "video");
  assert.equal(children[1].props.id, "dQw4w9WgXcQ");
  assert.equal(children.some((block) => block.props?.inlineVideo), false);
});

test("vídeos inline legados repetidos preservam as explicações sem exportar inlineVideo", () => {
  const exported = toStudentLesson({
    meta: { title: "Semana legada", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [{ id: "topic-legacy", type: "topic", props: { children: [
      { id: "legacy-prose-video-1", type: "prose", props: { body: "<p>Primeira explicação.</p>", inlineVideo: { id: "dQw4w9WgXcQ", title: "Exemplo em vídeo" } } },
      { id: "legacy-prose-video-2", type: "prose", props: { body: "<p>Segunda explicação.</p>", inlineVideo: { id: "dQw4w9WgXcQ", title: "Mesmo vídeo" } } }
    ] } }]
  });
  const children = exported.blocks.find((block) => block.type === "topic")?.props?.children || [];

  assert.deepEqual(children.map((block) => block.type), ["prose", "video", "prose"]);
  assert.equal(children[0].props.body, "<p>Primeira explicação.</p>");
  assert.equal(children[2].props.body, "<p>Segunda explicação.</p>");
  assert.equal(children.filter((block) => block.type === "video").length, 1);
  assert.equal(children.some((block) => block.props?.inlineVideo), false);
});

test("inlineVideo legado sem ID preserva prosa e descarta metadados internos", () => {
  const exported = toStudentLesson({
    meta: { title: "Semana legada", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [{ id: "topic-legacy", type: "topic", props: { children: [
      { id: "legacy-prose-video-empty", type: "prose", props: { body: "<p>Texto útil para o estudante.</p>", inlineVideo: { id: "", resourceId: "video-resource-interno", pedagogicalUse: "Somente para a mediação docente" } } }
    ] } }]
  });
  const prose = exported.blocks.find((block) => block.type === "topic")?.props?.children?.find((block) => block.type === "prose");
  const serialized = JSON.stringify(exported);

  assert.ok(prose);
  assert.equal(prose.props.body, "<p>Texto útil para o estudante.</p>");
  assert.equal("inlineVideo" in prose.props, false);
  assert.doesNotMatch(serialized, /video-resource-interno|Somente para a mediação docente/);
});

test("JSON do ClassAtelier não leva sugestões de recurso sem URL nem blocos de mídia vazios", () => {
  const exported = toStudentLesson({
    meta: { title: "Semana 1", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [
      { type: "materiais", props: { items: [{ type: "video", title: "Busca sugerida: a confirmar", href: "" }] } },
      { type: "imagem", props: { src: "", caption: "Imagem a confirmar" } },
      { type: "video", props: { id: "", title: "Vídeo a confirmar" } },
      { type: "materiais", props: { items: [{ type: "artigo", title: "Artigo conferido", href: "https://doi.org/10.1234/exemplo" }] } }
    ]
  });
  const serialized = JSON.stringify(exported);
  assert.doesNotMatch(serialized, /Busca sugerida|Imagem a confirmar|Vídeo a confirmar/);
  assert.equal(exported.blocks.filter((block) => block.type === "materiais").length, 1);
  assert.equal(exported.blocks.find((block) => block.type === "materiais").props.items[0].href, "https://doi.org/10.1234/exemplo");
});

test("exportação promove vídeos antigos de materiais e deduplica artigo por URL canônica", () => {
  const articleUrl = "https://www.example.org/artigo/?utm_source=classauthor#secao";
  const equivalentUrl = "https://example.org/artigo?fbclid=rastreamento";
  const exported = toStudentLesson({
    meta: { title: "Aula com recursos", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: {
      theme: "Tema",
      contentSections: [],
      activities: [],
      assessment: { questions: [] },
      references: [
        { citation: "SILVA. Artigo repetido.", href: equivalentUrl },
        { citation: "SILVA. Artigo repetido.", href: articleUrl }
      ]
    },
    blocks: [{ id: "topic-1", type: "topic", props: { children: [
      { id: "legacy-video", type: "prose", props: { resourceId: "legacy-video", body: "Ligação interna.", inlineVideo: { id: "dQw4w9WgXcQ", title: "Vídeo único", caption: "Legenda mantida", credit: "Canal de origem" } } },
      { id: "link-callout", type: "destaque", props: { title: "Acesse o artigo", body: `<p><a href="${equivalentUrl}">Abrir leitura</a></p>` } },
      { id: "material-1", type: "materiais", props: { items: [
        { type: "video", title: "Vídeo duplicado", href: "https://youtu.be/dQw4w9WgXcQ?si=compartilhamento" },
        { type: "artigo", title: "Artigo", source: "Revista Exemplo", href: articleUrl },
        { type: "artigo", title: "Mesmo artigo", source: "Outro rótulo", href: equivalentUrl }
      ] } },
      { id: "references-1", type: "referencias", props: { items: [
        { citation: "SILVA. Artigo repetido.", href: equivalentUrl },
        { citation: "SILVA. Artigo repetido.", href: articleUrl }
      ] } }
    ] } }]
  });
  const topic = exported.blocks.find((block) => block.type === "topic");
  const children = topic.props.children;
  const videos = children.filter((block) => block.type === "video");
  const materials = children.find((block) => block.type === "materiais");
  const references = children.find((block) => block.type === "referencias");
  assert.equal(videos.length, 1);
  assert.equal(videos[0].props.id, "dQw4w9WgXcQ");
  assert.equal(videos[0].props.credit, "Canal de origem");
  assert.equal(materials.props.items.length, 1);
  assert.equal(materials.props.items[0].source, "Revista Exemplo");
  assert.equal(references.props.items.length, 1);
  assert.doesNotMatch(references.props.items[0], /href=/);
  assert.equal(exported.lessonPlan.references.length, 1);
  assert.equal(exported.lessonPlan.references[0].href, "");
  const serialized = JSON.stringify(exported);
  assert.equal((serialized.match(/https:\/\/example\.org\/artigo/g) || []).length, 1);
  assert.doesNotMatch(serialized, /inlineVideo|utm_source|fbclid|compartilhamento|Ligação interna/);
});

test("vídeo do YouTube em materiais sem bloco dedicado é convertido para a área de mídia", () => {
  const exported = toStudentLesson({
    meta: { title: "Aula", courseTitle: "Curso", weekNumber: 1 },
    lessonPlan: { theme: "Tema", contentSections: [], activities: [], assessment: { questions: [] } },
    blocks: [{ id: "topic-1", type: "topic", props: { children: [
      { id: "materials-1", type: "materiais", props: { items: [{ type: "video", title: "Vídeo do curso", source: "Canal Exemplo", href: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }] } }
    ] } }]
  });
  const topic = exported.blocks.find((block) => block.type === "topic");
  const videos = topic.props.children.filter((block) => block.type === "video");
  assert.equal(videos.length, 1);
  assert.equal(videos[0].props.id, "dQw4w9WgXcQ");
  assert.equal(videos[0].props.title, "Vídeo do curso");
  assert.equal(videos[0].props.credit, "Canal Exemplo");
  assert.equal(topic.props.children.some((block) => block.type === "materiais"), false);
});

test("Material de Mediação em PDF é gerado separadamente", async () => {
  const input = normalizeCourseInput({ title: "Curso PDF", weeks: 1, hoursPerWeek: 2, objectives: ["Analisar"] });
  const lesson = buildFallbackLesson(input, 0);
  const guides = buildTeacherGuides(input, [lesson], []);
  const pdf = await createTeacherGuidePdf(input, guides, buildGeneralPlan(input, calculateCourseWorkload(input, input.formulaConfig, [lesson]), [lesson], guides));
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
});

test("Material de Mediação inclui mensagens distintas para WhatsApp e Moodle", () => {
  const input = normalizeCourseInput({ title: "Curso de mediação", weeks: 1, objectives: ["Aplicar"] });
  const lesson = buildFallbackLesson(input, 0);
  const [guide] = buildTeacherGuides(input, [lesson], [{}]);
  assert.equal(guide.mediationMessages.whatsapp.length, 3);
  assert.equal(guide.mediationMessages.moodle.length, 3);
  assert.notEqual(guide.mediationMessages.whatsapp[0].text, guide.mediationMessages.moodle[0].text);
  assert.match(guide.mediationMessages.whatsapp[0].text, /Curso de mediação/);
});

test("cálculo deriva itens do conteúdo usando perfil interno versionado", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 2, hoursPerWeek: 5, content: "Este é um texto-base substancial para a leitura da semana.", objectives: ["Conhecer"] });
  const lessons = [buildFallbackLesson(input, 0), buildFallbackLesson(input, 1)];
  const pending = calculateCourseWorkload(input, input.formulaConfig, lessons);
  assert.equal(pending.totalMinutes, 600);
  assert.equal(pending.formulaStatus, "internal-profile");
  assert.ok(pending.derivedMinutes > 0);
  assert.ok(pending.weeks[0].items.length > 0);
  const configured = calculateWeekWorkload(input, 0, { ratios: { content: 0.5, practice: 0.25, assessment: 0.15, review: 0.1 } }, lessons[0]);
  assert.equal(configured.formulaStatus, "configured");
  assert.equal(Object.values(configured.allocation).reduce((sum, value) => sum + value, 0), 300);
  const enriched = attachWorkloadToLessons(lessons, pending);
  assert.equal(enriched[0].lessonPlan.timePlan.items.length, pending.weeks[0].items.length);
  const general = buildGeneralPlan(input, pending, enriched);
  assert.equal(general.totals.targetHours, 10);
  assert.ok(general.categoryTotals.contentMinutes > 0);
});

test("carga separa texto-base, leituras obrigatórias/extras, vídeo, quiz e fórum", () => {
  const input = normalizeCourseInput({ title: "Curso", weeks: 1, hoursPerWeek: 5, objectives: ["Analisar"] });
  const lesson = normalizeLesson({ lessonPlan: { theme: "Semana aplicada", contentSections: [{ title: "Texto-base", body: Array.from({ length: 600 }, () => "conceito").join(" ") }], resources: { videos: [{ title: "Vídeo obrigatório", durationMinutes: 20, required: true }], readingsRequired: [{ title: "Artigo obrigatório", type: "Artigo científico", pages: 10, required: true }], readingsExtra: [{ title: "Leitura complementar", type: "Texto popular", pages: 5, required: false }] }, activities: [{ type: "fórum", title: "Fórum", count: 1 }, { type: "quiz", title: "Quiz", count: 1, unitDurationMinutes: 10 }] } }, input, 0);
  const workload = calculateWeekWorkload(input, input.formulaConfig, lesson);
  assert.ok(workload.breakdown.baseTextMinutes > 0);
  assert.ok(workload.breakdown.requiredReadingMinutes > 0);
  assert.ok(workload.breakdown.extraReadingMinutes > 0);
  assert.equal(workload.breakdown.requiredVideoMinutes, 20);
  assert.ok(workload.breakdown.quizMinutes > 0);
  assert.ok(workload.breakdown.forumMinutes > 0);
  assert.equal(workload.items.find((item) => item.category === "base-text")?.details.scope, "weekly-base-text");
});

test("perfil interno calcula leitura digital, artigo científico e texto popular", () => {
  assert.equal(Math.round(digitalContentMinutes(273)), 5);
  assert.equal(Math.round(readingMinutes({ type: "Artigo científico", pages: 10 })), 50);
  assert.equal(Math.round(readingMinutes({ type: "Texto popular", pages: 10 })), 30);
  assert.equal(Math.round(readingMinutes({ type: "Artigo científico", wordCount: 273 })), 5);
});

test("ZIP contém JSON do aluno e roteiro DOCX de webprática em pasta separada", async () => {
  const input = normalizeCourseInput({ title: "Curso ZIP", weeks: 2, hoursPerWeek: 1, objectives: ["Conhecer"], webPracticeEnabled: true, webPractices: [{ title: "Mapa de dados", weekNumber: 1, type: "Projeto aplicado", objective: "Aplicar conceitos", durationMinutes: 45, artifacts: [{ filename: "modelo.md", title: "Modelo", format: "markdown", content: "# Modelo" }] }] });
  const weeks = [buildFallbackLesson(input, 0), buildFallbackLesson(input, 1)];
  const workload = calculateCourseWorkload(input, input.formulaConfig, weeks);
  const enriched = attachWorkloadToLessons(weeks, workload);
  const buffer = await createWeeksZip(input, enriched, buildGeneralPlan(input, workload, enriched));
  const zip = await JSZip.loadAsync(buffer);
  const names = Object.keys(zip.files).filter((name) => name.endsWith("-ClassAtelier.json"));
  assert.equal(names.length, 2);
  assert.ok(names.every((name) => name.startsWith("classatelier/Semana")));
  assert.ok(zip.files["planejamento-geral.json"]);
  assert.ok(zip.files["professor/material-de-mediacao.pdf"]);
  assert.ok(Object.keys(zip.files).some((name) => name.includes("webpraticas/") && name.endsWith("guia-e-roteiro.md")));
  const docxName = Object.keys(zip.files).find((name) => name.endsWith("roteiro-webpratica.docx"));
  assert.ok(docxName);
  assert.equal((await zip.files[docxName].async("nodebuffer")).subarray(0, 2).toString(), "PK");
  assert.ok(Object.keys(zip.files).some((name) => name.endsWith("modelo.md")));
  const first = JSON.parse(await zip.files[names[0]].async("string"));
  assert.ok(first.lessonPlan.contentSections.length);
});


test("normaliza perfil acadêmico configurável", () => {
  const input = normalizeCourseInput({ title: "Políticas públicas", weeks: 1, hoursPerWeek: 4, academicProfile: { level: "pós-graduação", depth: "avançado", targetWords: 4200, minimumSections: 8, minimumReferences: 6, primarySourcesRequired: 2, discipline: "Administração pública", requiredAuthors: "Autor A\nAutor B", requireCounterarguments: true } });
  assert.equal(input.academicProfile.level, "pós-graduação");
  assert.equal(input.academicProfile.targetWords, 4200);
  assert.equal(input.academicProfile.minimumSections, 8);
  assert.equal(input.academicProfile.minimumReferences, 6);
  assert.equal(input.academicProfile.primarySourcesRequired, 2);
  assert.deepEqual(input.academicProfile.requiredAuthors, ["Autor A", "Autor B"]);
});

test("prompt acadêmico exige planejamento, evidência, fontes e revisão crítica", () => {
  const input = normalizeCourseInput({ title: "Gestão educacional", weeks: 1, hoursPerWeek: 4, academicProfile: { level: "pós-graduação", targetWords: 3800, minimumReferences: 5, primarySourcesRequired: 2 } });
  const prompt = buildWeekGenerationPrompt(input, 0, { theme: "Estado e políticas educacionais", claimsRequiringEvidence: [{ claim: "afirmação" }] });
  assert.match(prompt, /Perfil acadêmico desta trilha/i);
  assert.match(prompt, /mapa de evidências/i);
  assert.match(prompt, /fonte\(s\) acadêmica\(s\) ou oficial\(is\)/i);
  assert.match(prompt, /contraponto/i);
  assert.match(prompt, /não inventar dados bibliográficos/i);
});

test("herda identidade do curso no perfil acadêmico", () => {
  const input = normalizeCourseInput({ title: "Gestão educacional", level: "Avançado", audience: "estudantes de graduação", weeks: 1, hoursPerWeek: 4 });
  assert.equal(input.academicProfile.discipline, "Gestão educacional");
  assert.equal(input.academicProfile.level, "Avançado");
  assert.equal(input.academicProfile.depth, "avançado");
});

test("nomes de arquivo das semanas seguem o padrão do ClassAtelier", async () => {
  const { weekFileName } = await import("../src/aula-schema.js");
  assert.equal(weekFileName("Sistemas de Informação para Gestão Educacional (SIGE)", 3, "ClassAtelier.json"), "Semana03-sistemas-de-informacao-para-gestao-educacional-sige-ClassAtelier.json");
  assert.equal(weekFileName("Semana 4 — Dados e Indicadores", 4, "Quiz.xml"), "Semana04-dados-e-indicadores-Quiz.xml");
  assert.equal(weekFileName("", 1, "ClassAuthor.json"), "Semana01-aula-ClassAuthor.json");
  assert.ok(weekFileName("Um título muito longo ".repeat(8), 12, "ClassAtelier.json").length <= 90);
});
