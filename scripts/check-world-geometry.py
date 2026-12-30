"""Local WebGL regression. Requires Playwright for Python and Chromium.

Run after building: CHROMIUM_PATH=/path/to/chromium python scripts/check-world-geometry.py
To confirm the original bug use --root /path/to/build263 --baseline.
Optional --screenshots DIR saves an exterior and a shop interior.
"""
from argparse import ArgumentParser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os

from playwright.sync_api import sync_playwright

PROBE = """()=>{
 const D=modertonDebug,doors=D.doors,initial=doors.map(d=>d.open);
 const closedLeaks=[],obstructed=[],badDoorVertices=[],overlaps=[],blockedInteractions=[];
 for(const d of doors){
  const q={x:d.x,z:d.z,floor:d.f};
  d.open=0;
  if(!D.blocked(d.x,d.z,q,false,true))closedLeaks.push(d.id);
  for(const t of [0,.1,.5,.9,1]){
   d.open=t;
   const mesh=[];
   D.emitDoor(d,mesh);
   if(!mesh.every(Number.isFinite)||mesh.length%30!==0)badDoorVertices.push([d.id,t]);
  }
  for(let i=-6;i<=6;i++){
   const x=d.x+(d.axis==='z'?i*.08:0),z=d.z+(d.axis==='x'?i*.08:0);
   if(D.blocked(x,z,q,true,true)){obstructed.push(d.id);break;}
  }
 }
 doors.forEach((d,i)=>d.open=initial[i]);
 for(const b of D.buildings){
  for(const c of D.buildings){
   if(c.id>b.id&&Math.abs(c.x-b.x)<(c.w+b.w)/2-.01&&Math.abs(c.z-b.z)<(c.d+b.d)/2-.01)
    overlaps.push([b.id,c.id]);
  }
  for(const f of b.floors)for(const o of f.objects){
   if(o.actions&&D.blocked(o.x,o.z,{x:o.x,z:o.z,floor:f.f},true,true))
    blockedInteractions.push([b.id,o.name,o.x,o.z]);
  }
 }
 const lampsThroughBuildings=D.lampRecords.flatMap(p=>D.buildings.filter(b=>
  Math.abs(p.x-b.x)<b.w/2+.22&&Math.abs(p.z-b.z)<b.d/2+.22).map(b=>[b.id,p.x,p.z]));
 const gl=document.querySelector('#world').getContext('webgl');
 return {fallback:D.fallback,glError:gl?.getError(),buildings:D.buildings.length,houses:D.privateHouses.length,
  doors:doors.length,lamps:D.lampRecords.length,closedLeaks,obstructed,badDoorVertices,overlaps,
  lampsThroughBuildings,blockedInteractions};
}"""

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--chromium", default=os.environ.get("CHROMIUM_PATH"))
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if not (args.root / "dist" / "game.js").is_file():
        parser.error("Missing dist/game.js; build the application first.")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=args.root)) as srv:
        Thread(target=srv.serve_forever, daemon=True).start()
        try:
            probe(args, f"http://127.0.0.1:{srv.server_port}")
        finally:
            srv.shutdown()

def probe(args, url):
    launch_args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                   "--ignore-gpu-blocklist", "--mute-audio", "--disable-dev-shm-usage"]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium, args=launch_args)
        try:
            page = browser.new_page(viewport={"width": 800, "height": 500}, is_mobile=True, has_touch=True)
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.route("**/*", lambda route: route.continue_() if (
                route.request.url.startswith(url + "/")
                and not route.request.url.split("?")[0].lower().endswith((".mp3", ".bin", ".ogg", ".wav"))
            ) else route.abort())
            page.goto(url + "/?tablet=1&diagnostics&fps=lock30", wait_until="domcontentloaded", timeout=120_000)
            page.locator("#mlIntroPlay").click(timeout=120_000)
            page.wait_for_selector("#modertonBoot", state="hidden", timeout=120_000)
            result = page.evaluate(PROBE)
            print(json.dumps(result, indent=2, ensure_ascii=False), flush=True)
            assert result["fallback"] is False and result["glError"] == 0
            assert [result[k] for k in ("buildings", "houses", "doors", "lamps")] == [161, 112, 1372, 431]
            assert not any(result[k] for k in ("closedLeaks", "obstructed", "badDoorVertices", "overlaps"))
            expected = [149, 150, 151, 152] if args.baseline else []
            for key in ("lampsThroughBuildings", "blockedInteractions"):
                assert sorted(row[0] for row in result[key]) == expected, key
            if args.screenshots:
                args.screenshots.mkdir(parents=True, exist_ok=True)
                page.locator("#play").click(timeout=10_000)
                page.evaluate("""()=>{
                 const d=modertonDebug,h=d.privateHouses[0];
                 d.setTime(750);
                 Object.assign(d.player,{x:h.x+3.35,z:h.entryZ+3,yaw:Math.PI+.75,pitch:.19,floor:0});
                }""")
                page.wait_for_timeout(500)
                page.screenshot(path=args.screenshots / "house-roof.png")
                page.evaluate("""()=>{
                 const d=modertonDebug,b=d.buildings[149];
                 Object.assign(d.player,{x:b.x,z:b.z+1.35,yaw:Math.PI,pitch:.10,floor:0});
                }""")
                page.wait_for_timeout(500)
                page.screenshot(path=args.screenshots / "shop-interior.png")
            assert not errors, errors
        finally:
            browser.close()

if __name__ == "__main__":
    main()
