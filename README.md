# Exam Sprint

A phone-friendly Duolingo-style quiz app with selectable exam banks.

## Run

From this folder:

```sh
npm run start
```

Then open the shown address on your phone. If the phone is on the same Wi-Fi as this computer, use your computer's local network IP with port `8080`, for example `http://192.168.1.25:8080`.

## What It Does

- Opens directly into the ready exam and keeps progress locally on the device.
- Includes light and dark modes.
- Lets you choose between configured exams without deleting older exam files or progress.
- Builds 10-question multiple-choice lessons from formulas, concepts, existing multiple choice, cloze cards, and generated variants.
- Includes the imported 1000-question exam sprint bank.
- Generates reverse concept questions, formula-recognition questions, explanation questions, and exam-sentence completion questions from the base material.
- Prioritizes formula cards, unseen questions, due questions, and questions where your answers show weakness.
- Randomly builds each lesson from the full question pool.
- Repeats missed questions after 2, then 4, then 8, then 16 questions when you keep missing them.
- Saves covered questions, answer history, and review progress in browser storage.
- Saves progress separately per exam.
- Opens straight into the question flow with rendered formulas and no deck filtering.

## Security Notes

- GitHub Pages is public. Do not include private exam banks, secret notes, API keys, or anything that should not be downloadable.
- Progress and theme preferences are stored in browser `localStorage`, so avoid sensitive personal data on shared devices.
- The app loads MathJax from jsDelivr.

## Add Another Exam

1. Put the new question bank JSON in `data/`, for example `data/my_exam_quiz_data.json`.
2. Add it to `data/exams.json` with `"status": "ready"`.
3. Keep `data/se_duolingo_quiz_data.json` in place; that is the original Smart Environments exam.

## Study Fundamentals of Statistical Learning

Choose **Change exam → Fundamentals of Statistical Learning**. The Sapienza FoSL bank contains 822 questions across 36 topics based on the supplied course archive dated 7 December 2026. It covers probability, distributions, random vectors, conditional expectation, simulation, graphical models, convergence, statistical inference, bootstrap, density estimation, statistical distances, hypothesis testing, Bayesian inference, R, and the classwork.

Every question has four choices, a teaching explanation, and references to its source material. PDF references use the physical PDF page number. The bank includes 120 additional numerical practice questions across 20 calculation families, identified by the `numerical_practice` tag. These reinforce calculations with different values rather than representing extra syllabus topics.

FoSL questions use `\(...\)` delimiters for mathematical expressions, which MathJax typesets when available. R code uses literal text. Selected answers are compared exactly, preserving distinctions such as `*` versus `%*%`, `&` versus `&&`, Greek symbols, and decimal points. Progress remains separate for each exam.

The archive has no separate lecture slide files for hypothesis testing or Bayesian inference; these questions use the supplied training sets. The bank reflects the available archive, including its scope limits. R questions develop understanding of code and results; writing and running the course's R exercises still requires execution practice in R/RStudio.

The standalone `exam-sprint-offline.html` includes the new bank. Rebuild and validate it after changing course content:

```sh
node scripts/build-offline.mjs
node scripts/validate-fosl.mjs
```

Validation checks question structure, answer uniqueness, source/page references, app scoring and feedback, saved progress, existing exam compatibility, cache inclusion, and the embedded standalone bank.
