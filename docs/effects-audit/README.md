# Feature effects audit (not loaded by the sheet)

Raw scan of the extension's `data/local` (XPHB / XDMG) for features that change numbers on the sheet,
written by cheaper models in the draft effects format. Review before use; known mistakes:

- Jack of All Trades does not apply to initiative (2024 rules: only checks that use a skill).
- Save proficiency grants (Disciplined Survivor, Slippery Mind, ...) should turn the proficiency dot on, not add prof_bonus.
- Resilient is missing its +1 ability score increase.
- Item skill target names need checking against vars.js.

Files: `effects-classes-a.json` (Barbarian–Fighter), `effects-classes-b.json` (Monk–Wizard), `effects-feats.json`,
`effects-species-backgrounds.json`, `effects-items.json`.

Parked: the sheet only applies save/skill effects (features.js) and per-line bonus rows (vars.js) for now.
