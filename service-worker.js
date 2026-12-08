const APP_VERSION = "20261208-fosl-math-v1";
const CACHE_NAME = "exam-sprint-v21";
const ASSETS = [
  "./",
  "./index.html",
  `./styles.css?v=${APP_VERSION}`,
  `./app.js?v=${APP_VERSION}`,
  "./manifest.webmanifest",
  "./icon.svg",
  `./data/exams.json?v=${APP_VERSION}`,
  `./data/se_duolingo_quiz_data.json?v=${APP_VERSION}`,
  `./data/economics_computation_exam_questions.json?v=${APP_VERSION}`,
  `./data/economics_computation_exam_questions_set_2.json?v=${APP_VERSION}`,
  `./data/economics_computation_basic_pass_question_bank.json?v=${APP_VERSION}`,
  `./data/economics_computation_mc_pass_question_bank.json?v=${APP_VERSION}`,
  `./data/economics_computation_focus_multi_social_noregret.json?v=${APP_VERSION}`,
  `./data/fosl_question_bank.json?v=${APP_VERSION}`
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
