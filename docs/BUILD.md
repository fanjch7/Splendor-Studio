# Building and verifying Splendor Studio

For normal use, download one of the two [release ZIP files](https://github.com/fanjch7/Splendor-Studio/releases/latest). The build below is for contributors. Run from the repository root in a fresh Python environment with Git, npm, Node.js 22.12 or newer, and recent stable Rust with edition 2024 support. Python 3.10 or 3.11 is recommended. On Windows, the Rust host toolchain may require Visual Studio C++ build tools. Build dependencies and pinned model downloads require network access.

```sh
python -m pip install torch==2.3.0 numpy==1.24.4 onnx==1.16.1 protobuf==4.25.5
rustup target add wasm32-unknown-unknown
python build.py
python tests/packages.py
node tests/rules.mjs
node tests/coach.mjs
```

On macOS, use the Python command provided by your virtual environment. `build.py` installs the pinned JavaScript tools under `.cache` using `tooling/package-lock.json`. Rust dependencies are locked in `bridge/Cargo.lock`. Generated models, build caches and ZIPs are excluded from Git.

| Output | Contents |
| --- | --- |
| `extension/` | Unpacked Manifest V3 extension |
| `dist/portable/Splendor-Studio.html` | Local page with embedded worker, WASM and models |
| `splendor-studio.zip` | Unpacked-extension distribution |
| `splendor-studio-portable.zip` | Portable distribution, including licenses, starter guide and example |

### App icons

The extension uses `extension/mark.svg` for the header. The toolbar and tab use checked-in PNGs generated from this same vector. The portable page embeds both the vector and the tab icon. After editing the vector, set `CHROMIUM` to the path of a Chrome or Edge executable and run `node tooling/render-icons.cjs` before rebuilding. A normal build uses the checked-in icons.

## Integration and assumptions

1. `prepare.py` fetches [SplendoRust](https://github.com/paytonjjones/splendorust/tree/1828507b8d2f0e02bc03d102b9c6d29a54fa8d57) at a pinned commit. The bridge uses its rules, determinization, champion entity features and action mapping. An isolated source copy recognizes two additional noble requirements found in frame archives. Ordinary deals retain the original ten-noble shuffle. The browser loads the published single-batch ONNX file. A separate reference build uses the matching native weights for tests.
2. [DinoBoard](https://github.com/Dino-Board/DinoBoard/tree/b81d14aa7feed2f036d66c847831a20386504912) provides the two-player Token weights, KLENT 12h and PPO 12h. The 810-feature adapter matches card and noble embeddings by printed attributes. The production network's fused attention is expanded into standard ONNX operations for the WASM backend. The shared rules use completed single-player turns as the time feature. The upstream engine can also count intermediate actions. This is one source of differences from native play.
3. [Splendor-Puffer G10](https://github.com/Oswfrans/splendor-puffer/tree/1a03a24a8ef6c0658b6d6c8acf843657cae17539) uses 337 features and 76 logits. The build checks hashes before loading the upstream network definition and its weights-only checkpoint, then exports ONNX. G10 supplies payment and return priors. When a joint payment or return has multiple token orders, their probability masses are summed.
4. [domdomegg PPO](https://github.com/domdomegg/splendor/tree/426fa50e06fe99b40620131ca962f418824bb73a) supplies a 267-feature, 77-output policy and a legacy WASM engine for v1 playback. G10 supplies its missing value estimate and handles states with additional active nobles. SplendoRust also uses G10 for choosing a noble.
5. [ONNX Runtime Web 1.20.1](https://github.com/microsoft/onnxruntime/tree/v1.20.1) runs single-threaded in a dedicated worker. `portable.cjs` statically bundles the runtime factory and embeds the model buffers in an offline HTML file. Browser preferences and first-choice aggregates use local storage when available. Replay inputs and live game state are held in memory.

### How estimates are produced

The search worker receives only the current actor's observation. It cannot see the original deal seed or the order of cards in the deck. Search samples plausible hidden cards from that observation. Single-position search uses 0, 16, 64, 128, 256 or 512 simulations. Positive budgets use PUCT with a 1.65 exploration coefficient, 3% uniform prior mixing and an initial 0.08 reduction for unvisited moves. For a payment root with enough simulations, each legal payment is tried at least once.

The search tree keys children by the next observation, backs up values from the correct actor's perspective, and keeps same-seat subdecisions in the same turn. The search reuses up to 24 hidden worlds per decision. The single-position estimate is the raw model estimate in policy mode or the visit-weighted mean across all root edges in search mode. A move's visit fraction measures resource allocation.

Review samples 4 to 32 independent pairs of continuations from a new public-observation seed stream. Each pair applies the recorded and suggested actions to the same sampled hidden world, finishes that turn, and evaluates the next position with the value head or exact terminal result. For the recorded action, available payment and return choices are preserved. The marker threshold is a mean advantage of at least 0.08 and greater than twice the estimated standard error of paired differences. This is a screening rule. It does not account for model error or repeated testing. Chart points use the current actor's information expressed for the chosen seat. The chart is uncalibrated.

## Test commands

Use Chromium with extension support or point `CHROMIUM` to an Edge executable. To install matching test browsers, run `npx --yes playwright@1.57.0 install chromium webkit`. `tests/packages.py` validates archive integrity, matches the embedded models against the extension and unpacks both releases for testing.

```sh
node tests/smoke.cjs
python prepare.py --reference
node tests/verify.cjs
python -m pip install onnxruntime==1.19.2
python tests/dino_reference.py
node tests/benchmark.cjs
```

- Set `STUDY_EXT=.cache/studio-extension` to smoke-test the packaged extension. Set `STUDY_HTML=.cache/studio-portable/Splendor-Studio.html` instead to test the standalone page. Set `STUDY_WEBKIT=1` with the HTML option for WebKit. The smoke test uses a temporary profile, checks that there are no HTTP requests from the app, and saves only synthetic examples to `.cache`.
- `node tests/rules.mjs` checks optional and multi-gold payments, hidden information, action indices, snapshots, replay validation and an entire sample game. Optional file arguments exercise completed format-1 archives. `node tests/archives.cjs <file.json>` runs a separate browser review of a local archive, blocks HTTP requests and reports counts only.
- `tests/verify.cjs` compares Rust browser inference against the corresponding native network on eight observations. It also compares 76 G10 logits with a fixed PyTorch input. `tests/dino_reference.py` checks the expanded Token model against the upstream attention operator on the same eight input tensors. These comparisons isolate network conversion. They do not establish full equivalence of every encoder, rules engine or search setting.
- `STUDY_PAIRS=24` selects 24 paired openings for `tests/benchmark.cjs`. This is a reproducibility and integration test. The 48 games use raw policies. The six separate 512-simulation checks each repeat one opening. The four games in the user interface are intended as a short demonstration.

### v0.2.2 verification notes

The [Splendor Studio header](wordmark.png) and icons were checked in the packaged Edge extension and the offline Chrome and WebKit pages on Windows. The compact header was also checked at 35 viewport widths in two languages for new games, replays and branches. Testing on physical Mac hardware is pending.

The 83-decision example was exported by v0.2.1, saved in Studio and loaded again by v0.2.1 with identical parsed JSON. The version identifier remains `splendor-study-v2` for compatibility. All 18 vendor files, the search and rules modules and the example match the previous extension release byte for byte.

### v0.2.1 verification notes

The packaged Edge extension and portable Chrome and WebKit pages passed the browser tests on Windows. These checks include selecting a card without committing a move, choosing between purchase and reservation, expanding the five-row comparison, displaying exact search statistics, toggling color names, navigating the review chart and completing an optional payment. The rules suite again covered 256 games. Physical Mac testing is pending.

The layout check covered 18 viewport sizes from 320 to 1440 pixels wide. It checked horizontal overflow, price and gem overlap, bank and noble placement, and space for the five highlighted moves across 108 combinations of viewport and interface state. The [board](board.png) and [review](review.png) images use the included example game.

### v0.2.0 verification notes

The Windows verification run completed 256 randomized games, 27,237 decision steps and all eight action types. It covered 88 positions with optional payments and 50 positions allowing at least two gold tokens. In the network checks the maximum absolute errors were 0.0000129 for SplendoRust, 0.0000043 for DinoBoard Token and 0.0000034 for G10. Both packaged distributions passed the interactive smoke tests in their respective test browsers. Chrome and WebKit were tested on Windows with the standalone page, Edge with the unpacked extension. No physical Mac result is claimed.

All 48 synthetic games completed. The 635 positions sampled across those games share outcomes within a game and are drawn from a limited set of policies. They are unsuitable for a general playing-strength ranking or a claim of calibrated win probabilities. The sample image and example game in this repository are synthetic.
