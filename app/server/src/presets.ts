// Presets now live in the shared package (so the UI can render an identical
// preview). Re-exported here under the names the rest of the server uses.
export { effects as presets, presetList, renderPreset, type EffectDef } from "shared";
