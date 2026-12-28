import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {mkdirSync,existsSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
if(!process.argv[2])throw Error('Pass a fresh capture directory outside the source tree.');
const output=resolve(process.argv[2]);
const width=1440,height=900,fps=24;
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--disable-background-networking']});

async function capture(lang){
  const path=join(output,'dag-anything-'+lang+'.mp4');
  if(existsSync(path))throw Error('Choose a new output path.');
  const ctx=await browser.newContext({viewport:{width,height},locale:lang==='en'?'en-US':'zh-CN',offline:true,deviceScaleFactor:1});
  const p=await ctx.newPage();p.setDefaultTimeout(5000);
  const errors=[],events=[];
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('request',r=>{if(!/^(file|data|blob):/u.test(r.url()))errors.push(r.url());});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('../index.html#'+lang+'/q2',import.meta.url).href);
  await p.locator('.readingStatus').waitFor();
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.locator('.readingStatus').getAttribute('data-direction'),'R');
  const encoder=spawn(process.env.FFMPEG||'ffmpeg',['-nostdin','-n','-hide_banner','-loglevel','error',
    '-f','image2pipe','-vcodec','png','-framerate',String(fps),'-i','pipe:0','-an',
    '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-preset','fast','-crf','14','-threads','4','-movflags','+faststart',path],
    {stdio:['pipe','ignore','inherit']});
  const finish=once(encoder,'close');
  let frames=0,x=395,y=364;
  async function frame(repeats=1,pulse=-1){
    // Headless screenshots omit the OS cursor. Draw only its sampled position and click ring.
    await p.evaluate(({pulse})=>{
      const layer=document.querySelector('dialog[open]')||document.body;
      let cursor=document.querySelector('#capturePointer');
      if(!cursor){
        cursor=document.createElement('div');cursor.id='capturePointer';
        cursor.setAttribute('aria-hidden','true');
        cursor.style.cssText='position:fixed;inset:0 auto auto 0;width:1px;height:1px;pointer-events:none;z-index:2147483600';
        cursor.innerHTML='<svg width="78" height="78" viewBox="-35 -35 78 78" style="position:absolute;left:-35px;top:-35px;overflow:visible"><circle r="0" fill="none" stroke="#087467" stroke-width="3"/><path d="M0 0 1 25 8 19 13 30 18 28 13 17 22 16Z" fill="#132928" stroke="white" stroke-width="2.5" stroke-linejoin="round" style="filter:drop-shadow(0 2px 1px #0005)"/></svg>';
      }
      if(cursor.parentNode!==layer)layer.append(cursor);
      const [px,py]=window.captureMouse;
      cursor.style.transform='translate('+px+'px,'+py+'px)';
      const c=cursor.querySelector('circle');
      c.setAttribute('r',pulse<0?0:10+21*pulse);c.setAttribute('opacity',pulse<0?0:1-pulse);
    },{pulse});
    const pixels=await p.screenshot({type:'png',animations:'disabled'});
    for(let i=0;i<repeats;i++){
      if(!encoder.stdin.write(pixels))await once(encoder.stdin,'drain');
      frames++;
    }
  }
  async function move(tx,ty,n){
    const fromX=x,fromY=y;
    for(let i=1;i<=n;i++){
      const u=i/n,r=u*u*(3-2*u);
      x=fromX+(tx-fromX)*r;
      y=fromY+(ty-fromY)*r-17*Math.sin(u*Math.PI);
      await p.mouse.move(x,y);
      await frame();
    }
  }
  async function click(selector,dwell,fx=.8,travel=14){
    const el=p.locator(selector);
    await el.waitFor();
    const r=await el.boundingBox();
    const tx=r.x+r.width*fx,ty=r.y+r.height*.51;
    assert.ok(tx>0&&tx<width&&ty>0&&ty<height,selector);
    await move(tx,ty,travel);
    assert.ok(await el.evaluate((n,[x,y])=>n.contains(document.elementFromPoint(x,y)),[x,y]),'Covered target '+selector);
    await frame(3);await p.mouse.down();await frame(1,0);await p.mouse.up();
    await p.locator('body[aria-busy=true]').waitFor({state:'detached'});
    for(let i=1;i<=6;i++)await frame(1,i/6);
    const state=await p.locator('.readingStatus').getAttribute('data-direction');
    events.push({time:+((frames-6)/fps).toFixed(3),selector,state});
    await frame(dwell);
    return state;
  }
  try{
    await p.evaluate(()=>document.addEventListener('mousemove',e=>{window.captureMouse=[e.clientX,e.clientY];}));
    await p.mouse.move(x,y);await frame(37);
    await click('[data-act=chartRow][data-id=E]',40,.78,18);
    assert.match(await p.locator('mark').innerText(),/310 ms/);
    await click('dialog [data-act=close].primary',5,.72);
    await click('.follow [data-id=q1]',45,.84);
    assert.match(await p.locator('.statement').innerText(),/40%/);
    await click('[data-id=middle][data-act=dive]',26,.93,12);
    assert.equal(await click('.row[data-id=q3]',38,.7,17),'U');
    assert.equal(await click('[data-id=pricing][data-act=dive]',35,.94),'H');
    assert.equal(await click('.row[data-id=q2]',15,.58,19),'R');
    assert.equal(await click('#aside [data-act=sourceToggle][data-id=s1]',40,.83,17),'U');
    assert.equal(await click('#aside [data-act=restore]',7,.73,13),'R');
    await move(395,364,16);await frame(20);
    assert.deepEqual(errors,[]);
  }finally{
    encoder.stdin.end();
    const [status]=await finish;
    assert.equal(status,0);
    await ctx.close();
  }
  const report={lang,width,height,fps,frames,seconds:frames/fps,events,errors};
  writeFileSync(join(output,'capture-'+lang+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(report));
}
try{for(const lang of ['en','zh'])await capture(lang);}
finally{await browser.close();}
