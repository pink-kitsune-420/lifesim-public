// Which browser tests go with which part of the code. A browser test drives the page and imports nothing, so somebody has
// to say what it is about. `scripts/check/check.test.mjs` sees to it that none is forgotten.

/** `code` is matched against changed paths, `specs` against the names of files in `e2e/`, without `.spec.ts`. */
export const AREAS = {
  world: {
    code: /^apps\/web\/src\/(lib\/(world|physics|presentation|scene2d|sky|vr|camera)|components\/(world\/|WorldStage|InteriorMap|ExteriorMap))|^mods\/(core-life|home|building|jail|transport|animals|weather|water|timber|eras|spacecraft|combat|magic|town|city)\//,
    specs:
      /^(world|open-world|hands|things|small-things|falling-furniture|breaking|rooms|tabletop|jail|countryside|interior-rooms|animal-look|pictures|visual-assets-wizard|vr|camera-env)/,
  },
  figures: {
    code: /^apps\/web\/src\/lib\/(rig2d|rig3d|species|body-shape|character-effects|garment)|^packages\/bundled\/src\/character|^mods\/style\//,
    specs: /^(chibi|species|individual-features|portraits|phase5-6-styles|studio-(sprites|2d-parity|angle-sets|fabric|sculpt|layers))/,
  },
  studio: {
    code: /^apps\/web\/src\/(lib\/(studio|creator|export|scene3d|garment|cutscene)|components\/(creator|export|lab|stage|character|Anim|Anatomy|Body|Character|Choreo|Cutscene|Garment|Look|Pose|Puppet|Scene|Studio))|^mods\/(scenes|drawing|portraits)\//,
    specs:
      /^(studio-|animation-lab|character-studio|scene-studio|scenes|pose-rebuild|sandbox-studio|creator|drawing|exports|furniture-builder|cutscene-pack|phase(4|9|10)|world-forge)/,
  },
  boards: {
    code: /^mods\/activities\/|^apps\/web\/src\/components\/(Game|Board|House|Match|Poker|Solitaire)|^apps\/web\/src\/lib\/table/,
    specs: /^(board-timing|checkers|chess|poker|practice|guest-seat|solitaire|home-games|table-voice)/,
  },
  dialogue: {
    code: /^mods\/(ai|ai-dialogue|narrator|drama|social|story)\/|^apps\/web\/src\/(components\/(Dialog|Dialogue|Person|People|Model|Story)|lib\/dialog)/,
    specs: /^(ai|talk|dialog|cafe|do|narrator|moments|stories|resident-menu|model-check|group-permission|words|play-observer)$|^cafe-/,
  },
  daily: {
    code: /^mods\/(bank|health|phone|work|learning|diary|farming|fishing|foraging|crafting|style|industry|governments|infection|aspirations|power|augments)\/|^apps\/web\/src\/components\/(Bank|Cook|Dish|Digest|Exercise|Health|Kitchen|Market|Medical|Need|Owner|Phone|Pocket|Routine|Skill|Stats|Storage|Store|Browser)/,
    specs: /^(money|finance|fridge|fitness|cooking|carry-storage|diary|phone$|planning|features|roleplay-day|firstday|hubs-and-device|wait)/,
  },
  saves: {
    code: /^apps\/web\/src\/(lib\/(saves|session|remote|passports|observer)|components\/(Multiplayer|SharedLife))|^apps\/(world-server|relay|desktop)\/|^packages\/engine\//,
    specs: /^(saves|shared-world|release|distribution)/,
  },
  packs: {
    code: /^apps\/web\/src\/components\/(Pack|Mod|Extension)|^apps\/web\/src\/lib\/mod-list|^templates\/|wiki/,
    specs: /^(packs|board-pack|code-extension|wiki)/,
  },
  shell: {
    code: /^apps\/web\/src\/(App|app|main|components\/(Play|Pause|Dock|Keys|Layout|Pop|Page|Display|Game(Menu|Launcher)|Option|Action|Slot|Needs|Phase|Morning)|lib\/(ui|keys|navigation|pause|pins|view|shortcuts|display|workspace|perf))|^apps\/web\/index/,
    specs: /^(smoke|a11y|layout|keyboard|menu|navigation|mobile-navigation|modular-ui|pause-navigation|pins|workspace|phase(3|5-mono))/,
  },
};
/** Goes along with every browser check: does the game open and play at all? */
export const ALWAYS = ['smoke'];
/** Small and broad: between them they meet every mod, so they notice what nobody thought of. */
export const BROAD = [
  'mods/narrator/test/act.test.ts',
  'apps/web/test/keys.test.ts',
  'packages/bundled/test/cross-system-replay.test.ts',
  'packages/bundled/test/pack-catalog.test.ts',
];
