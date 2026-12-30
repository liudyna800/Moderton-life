"""Play the local release with genuine mobile CDP touch or PC keyboard input.
Usage: CHROME_BIN=/path/to/chromium python3 check-gameplay.py . mobile
If CHROME_BIN is unset, use the Chromium installed by Python Playwright.
No requests to external hosts or audio/AI media are permitted.
QA_SCREENSHOT=FILE saves the frame used in the non-blank-pixels test.
"""
from pathlib import Path
import json,threading,sys,math,os,base64
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root=str(Path(sys.argv[1]).resolve()); mode=sys.argv[2] if len(sys.argv)>2 else 'mobile'; query=os.environ.get('GAME_QUERY','tablet=1&safe=1&diagnostics&fps=lock30')
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*x): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=root)); threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}'
def record(k,v): print(json.dumps({k:v},ensure_ascii=False,default=str),flush=True)
with sync_playwright() as p:
    binary=os.environ.get('CHROME_BIN')
    browser=p.chromium.launch(executable_path=binary,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio','--disable-dev-shm-usage','--no-first-run'])
    mobile=mode=='mobile'; page=browser.new_page(viewport={'width':390 if mobile else 1024,'height':844 if mobile else 650},is_mobile=mobile,has_touch=mobile,device_scale_factor=1,accept_downloads=True)
    errors=[];logs=[];denied=[];results={}
    page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:logs.append(m.text[:300]) if m.type=='error' and 'ERR_FAILED' not in m.text and 'ERR_BLOCKED' not in m.text and 'ERR_ABORTED' not in m.text else None)
    page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url+'/') and not urlparse(route.request.url).path.lower().endswith(('.mp3','.bin','.ogg','.m4a','.wav','.flac')) else (denied.append(urlparse(route.request.url).path.rsplit('.',1)[-1][:12]),route.abort('blockedbyclient'))[-1])
    def test(k,fn,check=lambda x: bool(x)):
        try: v=fn(); ok=bool(check(v))
        except Exception as e: v=f'{type(e).__name__}: {e}';ok=False
        results[k]=ok;record(k,{'ok':ok,'actual':v}); return v
    def js(s): return page.evaluate('(arg)=>{const D=window.modertonDebug;'+s+'}')
    def bt(s):
        el=page.locator(s).first
        if mobile: el.tap(timeout=7000)
        else: el.click(timeout=7000)
    page.goto(url+'/?'+query,wait_until='domcontentloaded',timeout=120000)
    bt("#mlIntroPlay");record("intro",{"profile":query,"mode":mode});page.locator("#modertonBoot").wait_for(state="hidden",timeout=150000)
    page.wait_for_function("window.modertonDebug?.engine && document.querySelector('#play')",timeout=180000)
    page.wait_for_function("document.querySelector('#play').getBoundingClientRect().height>8",timeout=120000)
    test('city_boot',lambda:js("""return {n:D.npcs.length,c:D.cars.length,b:D.buildings.length,h:D.privateHouses.length,d:D.doors.length,places:D.places.length,homes:D.homes.length,dedupNPC:new Set(D.npcs.map(n=>n.id)).size,dedupDoor:new Set(D.doors.map(d=>d.id)).size,wasm:D.renderStats().rustStreets,webgl:!D.fallback,renderFrame:D.engine().renderFrame,rendered:D.renderStats().triangles,viewport:[innerWidth,innerHeight],bootText:document.querySelector('#play').textContent};"""),lambda a:a['n']==700 and a['c']==100 and a['b']==161 and a['d']==1372 and a['wasm'] and a['webgl'] and a['dedupNPC']==700 and a['dedupDoor']==1372)
    def phone_title():
        bt('#cityMenu95'); app=js("return !!document.querySelector('.phoneDevice');")
        bt('#cityClose'); back=js("return !!document.querySelector('#play') && D.paused() && document.querySelector('#overlay').style.display!=='none';")
        if not back: js("document.querySelector('#menu').click(); return true;")
        return {'opened':app,'returnedToTitle':back}
    test('phone_title_return',phone_title,lambda v:v['opened'] and v['returnedToTitle'])
    test('boot_to_street',lambda:(bt('#play'),page.wait_for_function("window.modertonDebug.paused()===false",timeout=15000),True)[-1])
    def enter_interaction():
        obj=js("const t=D.target();return t?{kind:t.kind,id:t.obj.id,open:t.obj.open,name:t.obj.name}:null;")
        if not obj or obj['kind']!='door': return {'target':obj}
        if mobile:bt('#interact')
        else:page.keyboard.press('e')
        page.wait_for_function("id=>modertonDebug.doors.find(d=>d.id===id)?.open>.95",arg=obj['id'],timeout=20000)
        return {'target':obj,'open':page.evaluate("id=>modertonDebug.doors.find(d=>d.id===id).open",obj['id'])}
    test('entrance_action_button',enter_interaction,lambda r:r.get('open',0)>.95)
    def pixels():
        # Read this frame from the game framebuffer, not Playwright screenshot().
        # A heavy SwiftShader compositor can spend 25s taking a viewport screenshot
        # despite a valid frame. Sampling WebGL also excludes overlaid HTML controls.
        pose=js("const p=D.player;return [p.yaw,p.pitch,p.x,p.z,p.floor];")
        try:
            image=page.evaluate("""()=>new Promise((resolve,reject)=>{const d=modertonDebug,cv=document.querySelector('#world'),p=d.player,gl=cv.getContext('webgl'),initial=d.engine().renderFrame;Object.assign(p,{x:-3.3,z:-6.5,floor:0,yaw:.25,pitch:.035});let tries=0;function check(){if(++tries>1600)return reject(Error('No fresh renderer frame'));if(d.engine().renderFrame<initial+2)return requestAnimationFrame(check);const w=cv.width,h=cv.height;gl.bindFramebuffer(gl.FRAMEBUFFER,null);const bb=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bb);const glError=gl.getError();let lo=255,hi=0;const bins=new Set;for(let y=0;y<h;y+=Math.max(1,Math.floor(h/40)))for(let x=0;x<w;x+=Math.max(1,Math.floor(w/70))){const k=(x+y*w)*4;bins.add((bb[k]/12|0)*484+(bb[k+1]/12|0)*22+(bb[k+2]/12|0));lo=Math.min(lo,bb[k],bb[k+1],bb[k+2]);hi=Math.max(hi,bb[k],bb[k+1],bb[k+2]);}const out=document.createElement('canvas');out.width=w;out.height=h;const ctx=out.getContext('2d'),im=ctx.createImageData(w,h);for(let y=0;y<h;y++)im.data.set(bb.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);ctx.putImageData(im,0,0);resolve({w,h,paletteBins:bins.size,lo,hi,glError,frame:d.engine().renderFrame,triangles:d.renderStats().triangles,mode:d.renderStats().mode,backend:gl.getParameter(gl.VERSION),wasm:d.renderStats().rustStreets,image:out.toDataURL('image/png').split(',')[1]});}requestAnimationFrame(check);})""")
            png=image.pop('image')
            if os.environ.get('QA_SCREENSHOT'):Path(os.environ['QA_SCREENSHOT']).write_bytes(base64.b64decode(png))
            return image
        finally:
            page.evaluate("o=>Object.assign(modertonDebug.player,{yaw:o[0],pitch:o[1],x:o[2],z:o[3],floor:o[4]})",pose)
    test('street_pixels',pixels,lambda v:v['paletteBins']>12 and (v['hi']-v['lo'])>40 and v['glError']==0)
    # Surface the actual CDP touch events that an emulated phone delivers (including capture).
    cdp=page.context.new_cdp_session(page)
    def touch(kind,points):return cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[dict(x=x,y=y,id=i,radiusX=2,radiusY=2,force=1) for i,x,y in points]})
    if mobile:
        def look():
            center=js("const r=document.querySelector('canvas').getBoundingClientRect();return [Math.round(r.x+r.width*.63),Math.round(r.y+r.height*.46)];");x,y=center
            before=js('return [D.player.yaw,D.player.pitch,document.elementFromPoint('+str(x)+','+str(y)+').id];')
            touch('touchStart',[(1,x,y)]);touch('touchMove',[(1,x+25,y+24)]);touch('touchEnd',[])
            after=js('return [D.player.yaw,D.player.pitch];');return [before,after,[round(after[i]-before[i],4) for i in range(2)]]
        test('touch_look',look,lambda a:abs(a[2][0])>.03 and abs(a[2][1])>.03)
        def joystick():
            b=page.locator('#joystick').bounding_box();x=b['x']+b['width']*.5;y=b['y']+b['height']*.5
            start=js('return [D.player.x,D.player.z];')
            touch('touchStart',[(1,x,y)]);touch('touchMove',[(1,x+b['width']*.26,y)])
            engaged=js("return document.querySelector('#joystick').classList.contains('engaged');")
            page.wait_for_timeout(2800);touch('touchEnd',[]);end=js("return [D.player.x,D.player.z,document.querySelector('#joystick').classList.contains('engaged')];")
            return {'distance':round(math.dist(start,end[:2]),4),'captured':engaged,'stuck':end[2]}
        test('touch_joystick',joystick,lambda a:a['distance']>.03 and a['captured'] and not a['stuck'])
    else:
        def keyboard():
            a=js('return [D.player.x,D.player.z];');page.keyboard.down('d');page.wait_for_timeout(2500);page.keyboard.up('d');b=js('return [D.player.x,D.player.z];');return math.dist(a,b)
        test('keyboard_move',keyboard,lambda a:a>.04)
    def click_menu(opener,selector):
        bt(opener);v=js('return {paused:D.paused(),panel:!!document.querySelector('+json.dumps(selector)+'),text:document.querySelector("#panel").innerText.slice(0,65)};');js("D.hidePanel();return true;");return v
    test('inventory_ui',lambda:click_menu('#inventoryBtn','#inventoryClose'),lambda a:a['paused'] and a['panel'])
    test('map_ui',lambda:click_menu('#mapOpen','.navigationPanel'),lambda a:a['paused'] and a['panel'])
    test('pause',lambda:(bt('#menu'),js("return D.paused() && !!document.querySelector('#play');"))[1])
    test('bank_ledger',lambda:js("""const a=D.getCash(),b=D.getBankBalance();let dep=D.bankTransfer(50,true), mid=D.getCash(),mb=D.getBankBalance(),wd=D.bankTransfer(50,false),over=D.bankTransfer(1000001,true),neg=D.bankTransfer(-1,true);return {a,b,dep,mid,mb,wd,over,neg,end:D.getCash(),endBank:D.getBankBalance()};"""),lambda a:a['dep'] and a['wd'] and a['mid']==a['a']-50 and a['mb']==a['b']+50 and a['end']==a['a'] and a['endBank']==a['b'] and not a['over'] and not a['neg'])
    test('groceries',lambda:js("""D.setTime(720);const b=D.buildings.find(b=>b.kiosk&&D.publicHours(b)),g=D.groceryCatalog[0];if(!b)return 'no open kiosk';const cash=D.getCash(),count=D.inventory[g.id]||0,stock=b.stock[g.id];const bought=D.purchaseProduct(b,g.id);return {bought,id:g.id,bldg:b.id,price:g.price,spent:cash-D.getCash(),stockDelta:stock-b.stock[g.id],bagDelta:D.inventory[g.id]-count};"""),lambda a:isinstance(a,dict) and a['bought'] and a['price']==a['spent'] and a['stockDelta']==a['bagDelta']==1)
    test('doors_geometry_index',lambda:js("""const d=D.doors.filter(d=>!Number.isFinite(d.x)||!Number.isFinite(d.z)||!D.buildings.includes(d.building));const b=D.buildings.filter(b=>!b.floors?.length);return {invalidDoors:d.length,emptyBuildings:b.length,roomCount:D.buildings.reduce((s,b)=>s+b.floors.reduce((k,f)=>k+(f.rooms?.length||0),0),0)};"""),lambda a:a['invalidDoors']==a['emptyBuildings']==0 and a['roomCount']>100)
    test('door_cycle',lambda:js("""const d=D.doors.find(d=>d.entry&&!d.building?.business&&!d.open&&!d.target);if(!d)return null;D.toggleDoor(d);for(let i=0;i<20;i++)D.animateDoors(.05);const open=d.open;D.toggleDoor(d);for(let i=0;i<30;i++)D.animateDoors(.05);return {id:d.id,open,closed:d.open};"""),lambda a:a and a['open']>.9 and a['closed']<.1)
    test('cross_midnight',lambda:js("""D.setTime(1428);const a=D.getGameTime();D.timeAdd(29);const b=D.getGameTime();return {a,b};"""),lambda v:v['b']['day']==v['a']['day']+1 and abs(v['b']['minutes']-17)<.001)
    test('save_restore',lambda:js("""let s=JSON.parse(JSON.stringify(D.snapshot()));s.cash=937;s.stats.food=31;s.minutes=503;s.day=8;D.importSave(s);const a=JSON.parse(localStorage.getItem('modertonlife-save'));return {n:a.citizens?.length,nc:a.traffic?.cars?.length,cash:D.getCash(),food:D.stats.food,day:a.day,minute:a.minutes,localCash:a.cash,localFood:a.stats?.food,valid:D.validSave(a),status:D.saveState(),snapBytes:JSON.stringify(s).length};"""),lambda a:a['n']==700 and a['cash']==a['localCash']==937 and a['food']==a['localFood']==31 and a['day']==8 and a['minute']==503 and a['valid'] and a['status']=='ok')
    test('reject_bad_import',lambda:js("""const a=D.getCash();let threw=false;try{D.importSave({day:0,cash:1,minutes:0,stats:{}})}catch{threw=true}return {threw,unchanged:D.getCash()===a};"""),lambda a:a['threw'] and a['unchanged'])
    test('sim_stress',lambda:js("""D.setTime(780);const ns=D.npcs.map(n=>[n.x,n.z]);const cs=D.cars.map(c=>D.trafficCarPose(c)).map(p=>[p.x,p.z]);for(let t=0;t<100;t++){D.trafficUpdate(.10);D.animateDoors(.10);D.npcUpdate(.10);}const nbad=D.npcs.filter(n=>![n.x,n.z,n.food,n.energy].every(Number.isFinite)).length,cbad=D.cars.filter(c=>!Object.values(((p)=>({x:p.x,z:p.z}))(D.trafficCarPose(c))).every(Number.isFinite)).length;return {ticks:100,residentsMoved:D.npcs.filter((n,i)=>Math.hypot(n.x-ns[i][0],n.z-ns[i][1])>.12).length,carsMoved:D.cars.filter((c,i)=>{let p=D.trafficCarPose(c);return Math.hypot(p.x-cs[i][0],p.z-cs[i][1])>.12}).length,nbad,cbad};"""),lambda a:a['nbad']==a['cbad']==0 and a['residentsMoved']>0 and a['carsMoved']>0)
    test('all_contacts_roundtrip',lambda:js("""const d=D.cityLife;for(const n of D.npcs)d.contact(n);const v=JSON.parse(JSON.stringify(D.snapshot()));for(const n of D.npcs)v.relationships[n.name]=1;const before=Object.keys(v.cityLife.contacts).length, names=Object.keys(v.relationships).length;D.importSave(v);const after=D.snapshot();return {before,after:Object.keys(after.cityLife.contacts).length,names,restoredNames:Object.keys(after.relationships).length,sameDay:Object.keys(after.cityLife.chatDay).length};"""),lambda a:a['before']==a['after']==a['sameDay']==700 and a['names']==a['restoredNames'])
    test('restart_persistence',lambda:(page.reload(wait_until='domcontentloaded'),bt('#mlIntroPlay'),page.wait_for_function("window.modertonDebug?.engine && document.querySelector('#play')",timeout=120000),js("return {cash:D.getCash(),day:D.getGameTime().day,n:D.npcs.length,valid:D.validSave(D.snapshot())};"))[-1],lambda a:a['cash']==937 and a['day']==8 and a['n']==700 and a['valid'])
    test('gl_health',lambda:js("""const gl=document.querySelector('#world').getContext('webgl');if(!gl)return null;const b=[];for(let i=0;i<16;i++){const e=gl.getError();if(!e)break;b.push(e);}return {version:gl.getParameter(gl.VERSION),errors:b,contextLost:gl.isContextLost()};"""),lambda a:a and not a['errors'] and not a['contextLost'])
    record('summary',{'tests':results,'pass':sum(results.values()),'count':len(results),'pageErrors':errors,'consoleErrors':logs[:12],'networkDenied':sorted(set(denied))});browser.close()
server.shutdown()
raise SystemExit(0 if all(results.values()) and not errors and not logs else 1)
