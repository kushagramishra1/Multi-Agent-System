# Frozen comparison, 18 December 2026

The UK-2026-12-18-v1 register has 60 development, 20 validation and 20 held-out cases. IDs and the evidence digest are in [the manifest](../benchmark/frozen-v1.json). Run `node scripts/frozen.mjs audit`. Any evidence drift requires a new version and review.

V1 divides the sum of seven ratings by 28. V2 applies percentage weights 20, 25, 20, 10, 10, 10 and 5 in rubric order. Both round to the nearest percentage point. Both use the same seven extracted ratings, evidence quotes and threshold gates. This isolates weighting effects. It does not reproduce historical search or predict full eligibility. The relevance target requires current eligibility and an open requirement, so expiry and eligibility misses must be reviewed separately.

On each authorized day run `node --env-file=.env.local scripts/frozen.mjs rate development`. The fixed service is software development. Gemini sees a frozen title and excerpt only with company, source and rubric. No fresh searches, reviewer labels or inferred outcomes are passed. Keep the private ratings. Do not rerate after seeing errors. The 15-attempt daily local allowance is shared with other local trials. The first pass rated 7 development cases. No independent ground truth was supplied.

After validating the blind review, run `node scripts/frozen.mjs compare development`. Repeat rate and compare for validation. Lock the decision rule and rating configuration before running test once. The script suppresses test errors and refuses to overwrite the private test report. Repeated decisions from test results require a new held-out sample. Existing A/B/C/D live-provider runs are separate experiments.

|Measure|V1|V2|
|---|---|---|
|Independently labeled cases|0|0|
|Accuracy, precision, recall, F1|Not evaluated|Not evaluated|
|Confusion matrix and error rates|Not evaluated|Not evaluated|
|70% acceptance thresholds|Unproven|Unproven|

Quality flags require separate human audits. Null means unavailable. The time and call figures reflect shared extraction work. No new scoring version was promoted.