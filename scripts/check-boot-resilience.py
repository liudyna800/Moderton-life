#!/usr/bin/env python3
"""Read-only local Chromium resilience tests; does not load audio or contact external AI."""
import argparse, json, time, urllib.parse
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser()
p.add_argument('url',nargs='?',default='http://127.0.0.1:8000/')
p.add_argument('--chromium',required=True)
p.add_argument('--baseline',action='store_true',help='Demonstrate the unverified script fallback in build 263')
a=p.parse_args(); origin=urllib.parse.urlsplit(a.url).netloc
base=a.url.rstrip('/')+'/?quality=balance&turbo=1&diagnostics&fps=lock30&cache=0'
results={}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=a.chromium,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio','--disable-dev-shm-usage'])
 def run(mode):
  ctx=browser.new_context(has_touch=True,is_mobile=True,viewport={'width':800,'height':500},device_scale_factor=1)
  page=ctx.new_page();calls=0;errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   nonlocal calls
   url=urllib.parse.urlsplit(r.request.url)
   if url.netloc!=origin or url.path.endswith(('.mp3','.bin')):r.abort();return
   if url.path.endswith('/config/graphics.js'):
    calls+=1
    if mode=='bad' or calls==1:
     r.fulfill(status=200,content_type='application/javascript',body='window.__mixedReleaseExecuted=true;');return
   r.continue_()
  page.route('**/*',route)
  page.goto(base,wait_until='domcontentloaded')
  page.locator('#mlIntroPlay').click(timeout=15000)
  if mode=='bad':
   page.wait_for_function("!document.getElementById('mlBootError').hidden || window.__mixedReleaseExecuted===true",timeout=30000)
   state=page.evaluate("()=>({executed:!!window.__mixedReleaseExecuted,error:document.getElementById('mlBootErrorText').textContent})")
   if a.baseline: assert state['executed'],state
   else:assert not state['executed'] and calls==2 and state['error'],(state,calls)
   results['corrupt_required_module']={**state,'attempts':calls}
  else:
   t=time.monotonic();page.wait_for_function("typeof modertonDebug!=='undefined' && document.querySelector('#modertonBoot').hidden",timeout=120000)
   state=page.evaluate("""()=>({title:document.title,executed:!!window.__mixedReleaseExecuted,residents:modertonDebug.npcs.length,cars:modertonDebug.cars.length,buildings:modertonDebug.buildings.length,wasm:modertonDebug.renderStats().rustStreets,webgl:!modertonDebug.fallback})""")
   assert calls==2 and not state['executed'] and state['residents']==700 and state['cars']==100 and state['buildings']==161 and state['webgl'] and not errors,(calls,state,errors)
   results['transient_corruption_retry']={**state,'attempts':calls,'seconds':round(time.monotonic()-t,2)}
   # Context loss before gameplay: a preexisting local save must be byte-identical.
   data=page.evaluate("""()=>{const k='modertonlife-save',s=JSON.stringify({...modertonDebug.snapshot(),qaMarker:'retain-on-menu'});localStorage.setItem(k,s);return s}""")
   page.evaluate("""()=>{const ctx=document.getElementById('world').getContext('webgl');const ext=ctx.getExtension('WEBGL_lose_context');if(!ext)throw Error('WEBGL_lose_context missing');ext.loseContext();}""")
   page.locator('#resumeGraphics').wait_for(timeout=15000)
   saved=page.evaluate("localStorage.getItem('modertonlife-save')")
   assert saved==data,('saved state changed on menu context loss',len(saved or ''),len(data))
   results['menu_context_loss']={'saveUnchanged':saved==data,'recoveryVisible':page.locator('#resumeGraphics').is_visible(),'errors':errors}
  ctx.close()
 run('bad')
 if not a.baseline:run('retry')
 browser.close()
print(json.dumps(results,ensure_ascii=False,indent=2))
