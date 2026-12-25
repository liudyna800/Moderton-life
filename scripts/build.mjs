// Reassemble the original shared-scope game source. Node.js, no dependencies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
const root = new URL('../', import.meta.url);
const files = [
  "src/engine/moderton-engine.js",
  "src/game/01-engine-and-world-primitives.js.part",
  "src/game/02-buildings-and-interiors.js.part",
  "src/game/03-street-decor-and-public-buildings.js.part",
  "src/game/04-commercial-buildings-and-city-layout.js.part",
  "src/game/05-gpu-buffers-and-world-visibility.js.part",
  "src/game/06-player-state-and-saves.js.part",
  "src/game/07-navigation-and-resident-spawn.js.part",
  "src/game/08-resident-memory-and-staff.js.part",
  "src/game/09-entrances-and-resident-routing.js.part",
  "src/game/10-resident-dialogue.js.part",
  "src/game/11-resident-activities-weather-and-services.js.part",
  "src/game/12-resident-planning.js.part",
  "src/game/13-collisions-stairs-and-resident-tick.js.part",
  "src/game/14-traffic-simulation.js.part",
  "src/game/15-resident-models-and-animation.js.part",
  "src/game/16-actor-shadows-and-vehicle-rendering.js.part",
  "src/game/17-graphics-effects-and-lighting.js.part",
  "src/game/18-controls-map-and-menus.js.part",
  "src/game/19-interactions-and-conversation-ui.js.part",
  "src/game/20-world-frame-and-hud.js.part",
  "src/game/21-spatial-audio.js.part",
  "src/game/22-city-life-and-phone.js.part",
  "src/game/23-startup-and-recovery.js.part"
];
const source = Buffer.concat(files.map(path => readFileSync(new URL(path, root))));
const output = new URL('dist/game.js', root);
new Script(source.toString('utf8'), { filename: 'dist/game.js' });
if (process.argv.includes('--check')) {
  if (!readFileSync(output).equals(source)) throw new Error('Stale game bundle: run node scripts/build.mjs');
  console.log('Game bundle matches sources; syntax OK.');
} else {
  mkdirSync(fileURLToPath(new URL('dist/', root)), { recursive: true });
  writeFileSync(output, source);
  console.log('Built dist/game.js from ' + (files.length - 1) + ' game sections and Moderton Engine.');
}

// Content-addressed startup assets. Unchanged files survive release upgrades.
import {createHash} from 'node:crypto';
const loader=new URL('src/loading.js',root);
const script=readFileSync(loader,'utf8');
const paths=JSON.parse(script.match(/^const modules=(.*);$/m)[1]).map(m=>m.src.split('?')[0]);
paths.push('./dist/visibility.wasm');
const hashes=Object.fromEntries(paths.map(path=>[path,createHash('sha256').update(readFileSync(new URL(path,root))).digest('hex')]));
const updated=script.replace(/^const digests=.*;$/m,'const digests='+JSON.stringify(hashes)+';');
if(process.argv.includes('--check')){
 if(updated!==script)throw Error('Stale loading manifest');
}else writeFileSync(loader,updated);
