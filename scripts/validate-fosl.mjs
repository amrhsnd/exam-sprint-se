import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const bank = JSON.parse(read("data/fosl_question_bank.json"));
const catalog = JSON.parse(read("data/exams.json"));
const appCode = read("app.js");
const savedState = new Map();
const sandbox = {
  document: { addEventListener() {}, querySelector() { return null; } },
  window: {},
  navigator: {},
  localStorage: {
    getItem(key) { return savedState.get(key) ?? null; },
    setItem(key, value) { savedState.set(key, value); }
  }
};
vm.runInNewContext(appCode.replace(/\}\)\(\);\s*$/, `
  globalThis.testApi = { app, normalizeCards, normalizeForCompare, buildChoices,
    buildLessonQueue, renderPrompt, renderSourceReferences, renderAnswerContent, renderAnswer, stateStorageKey,
    selectExam, submitChoice };
})();`), sandbox);
const api = sandbox.testApi;
assert.ok(api, "App normalization harness could not initialize");
api.app.data = bank;

const exam = catalog.exams.find((item) => item.id === "fundamentals-statistical-learning");
assert.equal(exam?.status, "ready");
assert.equal(exam.dataUrl, "./data/fosl_question_bank.json");
assert.ok(bank.questions?.length > 0, "Course must contain questions");
assert.equal(bank.metadata.counts.questions, bank.questions.length, "Question count is stale");
assert.ok(Array.isArray(bank.metadata.sources) && bank.metadata.sources.length > 0);
const sources = new Map();
for (const source of bank.metadata.sources) {
  assert.ok(source.id && !sources.has(source.id), `Duplicate or missing source id: ${source.id}`);
  assert.ok(source.title && source.path, `Incomplete source: ${source.id}`);
  assert.match(source.sha256, /^[a-f0-9]{64}$/, `Invalid source fingerprint: ${source.id}`);
  sources.set(source.id, source);
}

const ids = new Set();
const prompts = new Set();
const counts = { by_deck: {}, by_type: {}, by_difficulty: {} };
function numericValue(choice) {
  const text = choice.trim().replace(/−/g, "-");
  if (/^[+-]?\d+(?:\.\d+)?%?$/.test(text)) {
    return text.endsWith("%") ? Number(text.slice(0, -1)) / 100 : Number(text);
  }
  const ratio = text.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:\/|to)\s*([+-]?\d+(?:\.\d+)?)$/);
  return ratio && Number(ratio[2]) !== 0 ? Number(ratio[1]) / Number(ratio[2]) : null;
}
for (const question of bank.questions) {
  const prefix = question.id || "Question without id";
  assert.ok(typeof question.id === "string" && question.id.length > 0 && !ids.has(question.id), `${prefix}: duplicate or missing id`);
  ids.add(question.id);
  assert.ok(typeof question.prompt === "string" && question.prompt.trim().length > 0, `${prefix}: empty prompt`);
  const promptKey = question.prompt.trim().replace(/\s+/g, " ").toLowerCase();
  assert.ok(!prompts.has(promptKey), `${prefix}: duplicate prompt`);
  prompts.add(promptKey);
  assert.ok(["multiple_choice", "calculation", "identify_mistake", "formula"].includes(question.type), `${prefix}: unsupported type`);
  assert.ok([1, 2, 3].includes(question.priority), `${prefix}: invalid priority`);
  assert.ok(question.deck && question.difficulty, `${prefix}: missing topic or difficulty`);
  assert.ok(Array.isArray(question.choices) && question.choices.length === 4, `${prefix}: expected four choices`);
  assert.ok(question.choices.every((choice) => typeof choice === "string" && choice.trim()), `${prefix}: invalid choice`);
  assert.equal(new Set(question.choices).size, 4, `${prefix}: duplicate choices`);
  assert.equal(new Set(question.choices.map(api.normalizeForCompare)).size, 4, `${prefix}: choices collide under app answer matching`);
  const numericChoices = question.choices.map((choice) => [choice, numericValue(choice)]).filter(([, value]) => value !== null);
  for (let first = 0; first < numericChoices.length; first += 1) {
    for (let second = first + 1; second < numericChoices.length; second += 1) {
      assert.ok(Math.abs(numericChoices[first][1] - numericChoices[second][1]) > 1e-12,
        `${prefix}: mathematically equivalent choices ${numericChoices[first][0]} and ${numericChoices[second][0]}`);
    }
  }
  assert.ok(typeof question.answer === "string" && question.choices.includes(question.answer), `${prefix}: answer must exactly match a choice`);
  assert.ok(typeof question.explanation === "string" && question.explanation.trim().length > 0, `${prefix}: missing explanation`);
  assert.ok(Array.isArray(question.tags) && question.tags.length > 0, `${prefix}: missing tags`);
  assert.ok(Array.isArray(question.source_refs) && question.source_refs.length > 0, `${prefix}: missing source references`);
  for (const reference of question.source_refs) {
    const source = sources.get(reference.source_id);
    assert.ok(source, `${prefix}: unknown source ${reference.source_id}`);
    assert.ok(Array.isArray(reference.pages), `${prefix}: source pages must be an array`);
    if (/\.pdf$/i.test(source.path)) {
      assert.ok(reference.pages.length > 0, `${prefix}: PDF reference has no pages`);
      assert.ok(Number.isInteger(source.pages) && source.pages > 0, `${prefix}: PDF source has no page count`);
    }
    for (const page of reference.pages) {
      assert.ok(Number.isInteger(page) && page >= 1 && page <= source.pages, `${prefix}: page ${page} is outside ${reference.source_id}`);
    }
  }
  for (const [group, field] of [["by_deck", "deck"], ["by_type", "type"], ["by_difficulty", "difficulty"]]) {
    counts[group][question[field]] = (counts[group][question[field]] || 0) + 1;
  }
}
for (const group of Object.keys(counts)) {
  if (bank.metadata.counts[group]) assert.deepEqual(bank.metadata.counts[group], counts[group], `Stale ${group} counts`);
}

api.app.data = bank;
api.app.cards = api.normalizeCards(bank);
assert.equal(api.app.cards.length, bank.questions.length, "App dropped questions or generated unrequested variants");
for (let index = 0; index < api.app.cards.length; index += 1) {
  const card = api.app.cards[index];
  const question = bank.questions[index];
  assert.equal(card.id, question.id);
  assert.equal(card.answer, question.answer);
  assert.equal(JSON.stringify(card.source_refs), JSON.stringify(question.source_refs), `${card.id}: source references lost during normalization`);
  const choices = api.buildChoices(card);
  assert.equal(choices.length, 4, `${card.id}: app did not offer four choices`);
  assert.ok(choices.includes(card.answer), `${card.id}: app omitted correct answer`);
  assert.equal(new Set(choices.map(api.normalizeForCompare)).size, 4, `${card.id}: app offers equivalent answers`);
  const citation = api.renderSourceReferences(card);
  assert.match(citation, /Source: /, `${card.id}: source reference not rendered`);
  assert.ok(!citation.includes("/Users/"), `${card.id}: source citation exposes a local absolute path`);
}
const queue = api.buildLessonQueue();
assert.equal(queue.length, Math.min(10, bank.questions.length));
assert.equal(new Set(queue).size, queue.length, "Lesson repeats a question before first answer");
assert.ok(queue.every((id) => ids.has(id)), "Lesson includes unknown questions");
assert.notEqual(api.stateStorageKey(exam.id), api.stateStorageKey("smart-environments"), "Course progress shares another course's storage key");

assert.equal(bank.metadata.math_format, "explicit_tex");
assert.notEqual(api.normalizeForCompare("*"), api.normalizeForCompare("%*%"), "R elementwise and matrix operators must score differently");
assert.notEqual(api.normalizeForCompare("&"), api.normalizeForCompare("&&"), "R vector and scalar operators must score differently");
assert.notEqual(api.normalizeForCompare("π"), api.normalizeForCompare("p"), "Greek symbols and Latin letters must remain distinct");
assert.notEqual(api.normalizeForCompare("0.1"), api.normalizeForCompare("01"), "Decimal points must remain significant");
assert.notEqual(api.normalizeForCompare("x[!is.na(x)]"), api.normalizeForCompare("x[is.na(x)]"), "Negated R predicates must remain distinct");
assert.equal(api.renderAnswerContent("sqrt(x^2) < 3"), "sqrt(x^2) &lt; 3", "Plain math must not be interpreted as TeX");
assert.ok(!api.renderAnswer({ type: "formula", answer: "x^2=9", latex: "x^2=9" }).includes("math-block"), "Plain math formula card still invokes TeX");

const mathCard = api.app.cards.find((card) => card.id === "FOSL-P0028");
assert.match(api.renderPrompt(mathCard), /\\\(P\(A \\mid\s+B\)\\\)/);
assert.match(api.renderAnswerContent(mathCard.answer), /\\cap\s+B/);
const calculation = api.app.cards.find((card) => card.id === "FOSL-N0006");
assert.match(api.renderAnswer(calculation), /\\sqrt\{36\}/);
const rCard = api.app.cards.find((card) => card.id === "FOSL-R0027");
assert.equal(api.renderAnswerContent(rCard.answer), 'fit<span class="tex2jax_ignore">$</span>root');


const readyData = Object.fromEntries(catalog.exams.filter((item) => item.status === "ready")
  .map((item) => [item.dataUrl, JSON.parse(read(item.dataUrl.replace(/^\.\//, "")))]));
sandbox.window.EXAM_SPRINT_DATA_BY_URL = readyData;
api.app.exams = catalog.exams;
for (const name of ["courseLabel", "coveredValue", "answeredValue", "reviewValue", "userArea", "lessonPanel"]) {
  api.app.els[name] = { innerHTML: "", textContent: "" };
}
const oldProgressKey = api.stateStorageKey("smart-environments");
const oldProgress = JSON.stringify({ cards: { legacy: { seen: 3 } }, lastMistakes: [] });
savedState.set(oldProgressKey, oldProgress);
await api.selectExam(exam.id);
assert.equal(api.app.els.courseLabel.textContent, exam.title, "Course selection did not update the UI");
assert.equal(api.app.cards.length, bank.questions.length);
const scoringCard = api.app.cards.find((card) => card.id === "FOSL-R0021") || api.app.cards[0];
api.app.session.queue = [scoringCard.id];
const wrongAnswer = scoringCard.choices.find((choice) => choice !== scoringCard.answer);
api.submitChoice(wrongAnswer);
assert.equal(api.app.session.interaction.result, "wrong", "Distractor was incorrectly accepted");
assert.equal(api.app.state.cards[scoringCard.id].wrong, 1, "Wrong answer was not recorded");
assert.ok(api.app.els.lessonPanel.innerHTML.includes("Source: "), "Feedback omitted source references");
api.submitChoice(scoringCard.answer);
assert.equal(api.app.state.cards[scoringCard.id].seen, 1, "Repeated submission changed progress");
await api.selectExam(exam.id);
assert.equal(api.app.state.cards[scoringCard.id].wrong, 1, "Course reload lost saved progress");
api.app.session.queue = [scoringCard.id];
api.submitChoice(scoringCard.answer);
assert.equal(api.app.session.interaction.result, "correct", "Correct choice was not accepted");
assert.equal(api.app.state.cards[scoringCard.id].correct, 1, "Correct answer was not recorded");
assert.equal(savedState.get(oldProgressKey), oldProgress, "New course modified existing course progress");

api.app.data = { metadata: { sources: [{ id: "unsafe", title: '<img src=x onerror="alert(1)">' }] } };
const safeCitation = api.renderSourceReferences({ source_refs: [{ source_id: "unsafe", pages: [1] }] });
assert.ok(!safeCitation.includes("<img"), "Source title must be escaped");
assert.match(safeCitation, /&lt;img/);
assert.equal(api.renderSourceReferences({}), "", "Old banks without source references must still render");

for (const item of catalog.exams.filter((entry) => entry.status === "ready")) {
  const data = JSON.parse(read(item.dataUrl.replace(/^\.\//, "")));
  const normalized = api.normalizeCards(data);
  assert.ok(normalized.length > 0, `${item.id}: existing course no longer normalizes`);
}

const version = appCode.match(/const APP_VERSION = "([^"]+)"/)[1];
const worker = read("service-worker.js");
assert.ok(worker.includes(`const APP_VERSION = "${version}"`), "Service worker version differs from app");
assert.ok(worker.includes("./data/fosl_question_bank.json?v=${APP_VERSION}"), "Course is missing from offline cache");
assert.ok(read("index.html").includes(`./app.js?v=${version}`), "HTML uses stale app version");
const offlineHtml = read("exam-sprint-offline.html");
const embeddedData = offlineHtml.match(/<script>(window\.EXAM_SPRINT_EXAMS=[\s\S]*?)<\/script>/);
assert.ok(embeddedData, "Standalone app is missing embedded course data");
const offlineSandbox = { window: {} };
vm.runInNewContext(embeddedData[1], offlineSandbox);
const fingerprint = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
assert.equal(fingerprint(offlineSandbox.window.EXAM_SPRINT_DATA_BY_URL[exam.dataUrl]), fingerprint(bank), "Standalone app has a stale course bank; run node scripts/build-offline.mjs");
assert.equal(fingerprint(offlineSandbox.window.EXAM_SPRINT_EXAMS), fingerprint(catalog.exams), "Standalone app has a stale course catalog; run node scripts/build-offline.mjs");
assert.ok(offlineHtml.includes(appCode.replace(/<\/script/gi, "<\\/script")), "Standalone app embeds stale app code");
assert.ok(offlineSandbox.window.EXAM_SPRINT_EXAMS.some((item) => item.id === exam.id && item.status === "ready"));

console.log(`Validated ${bank.questions.length} questions, ${Object.keys(counts.by_deck).length} topics, ${sources.size} sources; app normalization, answers, citations, course isolation, cache, existing courses, and standalone bundle passed.`);
