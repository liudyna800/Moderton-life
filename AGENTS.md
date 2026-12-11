# Moderton Life development

Edit the relevant canonical source section under src/game/ or existing independent modules. Do not read or edit dist/game.js wholesale: it is generated. The shared renderer, spatial index, navigation and scheduler live in src/engine/. See src/game/README.md for the map. Keep section order and shared scope intact. After changing sections, run node scripts/build.mjs and node scripts/build.mjs --check; commit the updated generated bundle with the source changes. Avoid reading binary audio packs or unrelated assets when editing code.
