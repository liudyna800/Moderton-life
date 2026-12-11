# Game source layout

The canonical editable game source is `src/game/*.js.part`, in numeric order. These are ordered source sections, not independent ES modules: the original game deliberately shares a single lexical scope and initialization order. Do not load individual parts as scripts. The browser runs the checked-in generated `dist/game.js`. The build prepends `src/engine/moderton-engine.js`, which owns WebGL mesh storage, street mesh preparation, spatial indices, outdoor routing, and resident scheduling.

After editing a section, run `node scripts/build.mjs`, then `node scripts/build.mjs --check`. Commit both the changed section and the regenerated bundle. No npm install is required. The check verifies exact byte equality and JavaScript syntax. GitHub Pages continues to serve the static index and bundle without a build service.

For code review and AI-assisted changes, inspect the relevant source sections, never the generated bundle unless debugging a build discrepancy. Existing standalone modules under src/ai, src/audio, src/data and src/rendering are unchanged.

| Section | File |
| --- | --- |
| engine and world primitives | `src/game/01-engine-and-world-primitives.js.part` |
| buildings and interiors | `src/game/02-buildings-and-interiors.js.part` |
| street decor and public buildings | `src/game/03-street-decor-and-public-buildings.js.part` |
| commercial buildings and city layout | `src/game/04-commercial-buildings-and-city-layout.js.part` |
| gpu buffers and world visibility | `src/game/05-gpu-buffers-and-world-visibility.js.part` |
| player state and saves | `src/game/06-player-state-and-saves.js.part` |
| navigation and resident spawn | `src/game/07-navigation-and-resident-spawn.js.part` |
| resident memory and staff | `src/game/08-resident-memory-and-staff.js.part` |
| entrances and resident routing | `src/game/09-entrances-and-resident-routing.js.part` |
| resident dialogue | `src/game/10-resident-dialogue.js.part` |
| resident activities weather and services | `src/game/11-resident-activities-weather-and-services.js.part` |
| resident planning | `src/game/12-resident-planning.js.part` |
| collisions stairs and resident tick | `src/game/13-collisions-stairs-and-resident-tick.js.part` |
| traffic simulation | `src/game/14-traffic-simulation.js.part` |
| resident models and animation | `src/game/15-resident-models-and-animation.js.part` |
| actor shadows and vehicle rendering | `src/game/16-actor-shadows-and-vehicle-rendering.js.part` |
| graphics effects and lighting | `src/game/17-graphics-effects-and-lighting.js.part` |
| controls map and menus | `src/game/18-controls-map-and-menus.js.part` |
| interactions and conversation ui | `src/game/19-interactions-and-conversation-ui.js.part` |
| world frame and hud | `src/game/20-world-frame-and-hud.js.part` |
| spatial audio | `src/game/21-spatial-audio.js.part` |
| city life and phone | `src/game/22-city-life-and-phone.js.part` |
| startup and recovery | `src/game/23-startup-and-recovery.js.part` |
