# Development roadmap

## v0.1 · Offline study

- [x] Independent Manifest V3 extension with no host permissions
- [x] Two open policies, shared legal decisions and blind-card redaction
- [x] Daily position, first-choice tracking and local practice
- [x] Validated v1 replay import/export, timeline and disagreement navigation
- [x] Paired four-game comparison, bilingual UI and browser tests

## v0.2 · Rules and replay coverage

1. Add golden fixtures for discard, multiple nobles, empty piles and hidden reservations. Cross-check against both upstream encoders.
2. Support discretionary gold payment with a versioned replay schema. Preserve v1 playback and distinguish unsupported actions in each adapter.
3. Add a documented import format for completed external games. Validate move legality and strip private identifiers before saving.

## v0.3 · Engine adapters

1. Separate engine loading, action mapping, inference and capability reporting. Add SplendoRust after validating public checkpoint provenance, rule parity and WASM latency.
2. Evaluate DinoBoard as an optional adapter. Require browser-compatible inference and a distinct label for search visit fractions.
3. Measure latency and agreement on reproducible paired seeds. Publish sample sizes and uncertainty before drawing strength conclusions.

## v0.4 · Review

1. Validate a value estimator on held-out games before exposing a win probability chart.
2. Test alternative moves with paired continuations before assigning mistake labels.
3. Add local puzzle collections, spaced repetition and a reproducible engine comparison report.
