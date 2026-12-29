# Roadmap

Splendor Studio focuses on local two-player practice, model comparison and post-game review. It uses public upstream weights. Each release should work without a running inference server.

## v0.2.4 · Practice panel

- [x] Add a floating read-only panel for supported practice tables, with per-move visit shares.
- [x] Show printed costs, bonus colors, points and card positions.

## v0.2.2 · Splendor Studio

- [x] Use the new name and faceted S in the extension, offline page and downloads.
- [x] Preserve the replay format and support both earlier generations of saved games.

## v0.2.1 · Board and review

- [x] Select cards on the board, browse actions by type and optionally display color names.
- [x] Compare key moves side by side with the full ranking and search statistics available on demand.
- [x] Compact review chart with seat selection, a flag menu and direct jumps.
- [x] Responsive desktop and narrow-screen layouts with local vector artwork.

## v0.2.0 · Engines and records

- [x] Portable HTML and a Chromium Manifest V3 extension from one codebase. Local inference and bilingual controls.
- [x] Six selectable policies from four projects, including SplendoRust and three DinoBoard checkpoints.
- [x] List legal payments after discounts, allow discretionary gold substitutions and preview remaining tokens.
- [x] Import Study v1/v2, two-player SplendoRust journals and completed single-view format-1 BGA frame archives. Preserve an original line while exploring a branch.
- [x] Search by action, seat, round and step. Configure single-position and whole-game PUCT budgets separately, up to 512 simulations.
- [x] Plot seat-adjusted estimates and flag candidate mistakes using matched samples. Expose gaps, sample counts and sampling error.
- [x] Check packaged files, compare outputs with upstream references and run end-to-end browser tests.

## Next checks

1. Validate on physical Intel and Apple silicon Macs, including local file opening, large-model startup, import/export and memory use.
2. Expand format coverage with documented converters and synthetic edge cases for replay variants. Preserve the rule that a later reveal cannot repair earlier hidden information for analysis.
3. Evaluate estimation error and calibration on a larger, independent sample. Report uncertainty by game. Check whether a flag survives changes in model and search budget.
4. Profile full-game review and compare batching approaches at equal search budgets. Keep long jobs cancellable.

## v0.1.0 · Original release

Independent Chromium extension, G10 and PPO adapters, daily practice, paired local matches and Study v1 records.

See [building and verification](docs/BUILD.md) and [replay formats](docs/FORMATS.md).
