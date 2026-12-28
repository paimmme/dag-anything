import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.argv[2]?resolve(process.argv[2]):null;
if(output)mkdirSync(output,{recursive:true});
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--disable-background-networking']});
const errors=[],requests=[];
let last;
const log=(label,result={})=>console.log(JSON.stringify({label,...result}));
const cli=(...args)=>JSON.parse(execFileSync(process.execPath,['cli.mjs',...args],{encoding:'utf8',cwd:root}));

async function tab(lang,w,h,hash=''){
  const mobile=w<850;
  const ctx=await browser.newContext({offline:true,hasTouch:mobile,viewport:{width:w,height:h},locale:lang==='zh'?'zh-CN':'en-US',acceptDownloads:true});
  const p=last=await ctx.newPage();
  p.setDefaultTimeout(4400);
  p.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))requests.push(r.url());});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('dialog',d=>d.accept());
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.lastCopied=text;}}}));
  await p.goto(pathToFileURL(join(root,'index.html')).href+hash);
  const el=s=>p.locator(s);
  const busy=async()=>el('body[aria-busy=true]').waitFor({state:'detached'});
  const act=(a,id,where='')=>el(where+' [data-act="'+a+'"]'+(id==null?'':'[data-id="'+id+'"]')).filter({visible:true});
  const hit=async(a,id,base)=>{
    const b=act(a,id,base);
    await (mobile?b.tap():b.click());await busy();
  };
  const state=()=>el('.readingStatus').getAttribute('data-direction');
  const has=async(s,text)=>assert.ok((await el(s).first().innerText()).includes(text),s+' did not contain '+text);
  const fits=async()=>{
    const found=await p.evaluate(()=>Array.from(document.querySelectorAll('body,main,#title,#sentences,.row,#aside,.measureRow,.axis,.medianLine,.chartHead,.log,.edge,#scrollPane,.notice,dialog,.panelTop,.top,.nodeTools,.inputStack,.inline,#foot')).filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>[x.id||x.className||x.tagName,x.clientWidth,x.scrollWidth]));
    assert.deepEqual(found,[],w+'px '+JSON.stringify(found));
  };
  const shot=async name=>{
    await p.mouse.move(0,0);await fits();
    if(!output)return;
    await el('#toast').waitFor({state:'hidden'});
    await p.waitForTimeout(mobile?260:175);
    await p.screenshot({path:join(output,name+'.png'),animations:'disabled'});
  };
  const key=async value=>{await p.keyboard.press(value);await busy();};
  const paste=async text=>p.evaluate(value=>{
    const payload=new DataTransfer();payload.setData('text/plain',value);
    document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:payload,bubbles:true,cancelable:true}));
  },text);
  await el('.readingStatus').waitFor();await busy();
  return {p,ctx,el,act,hit,state,has,fits,shot,key,paste};
}
async function script(lang){
  const {ctx,p,el,act,hit,state,has,shot,fits,key,paste}=await tab(lang,1440,900);
  const en=lang==='en';
  const sample='examples/cache/'+lang+'/';
  const raw=readFileSync(join(root,sample+'timings.txt'),'utf8');
  await has('h1',en?'cache':'缓存');assert.equal(await state(),'R');
  assert.equal(await el('.measureRow').count(),5);
  assert.deepEqual(await el('.delta').allTextContents(),['−45','−85','−80','−90','+70']);
  await has('.medianLine','−40%');await shot('reader-'+lang);
  for(const k of ['A','B','C','D','E']){
    await hit('chartRow',k);
    assert.equal(await el('.sourceText mark').textContent(),raw.split('\n')[1+k.charCodeAt(0)-65]);
    assert.equal(await el('.sourceText').textContent(),raw);
    if(k==='E')await shot('quote-'+lang);
    await key('Escape');
  }
  await hit('follow','q1','#aside');
  await has('.statement','(200 − 120) / 200 = 40%');await shot('calculation-'+lang);
  await hit('dive','middle');
  assert.equal(await state(),'S');
  await hit('quote',0);await has('.sourceText mark',en?'third':'第三');
  await key('Escape');await key('Escape');await has('.statement','40%');await hit('return');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.id),'q1');
  await key('ArrowDown');assert.equal(await state(),'R');
  await key('ArrowDown');assert.equal(await state(),'U');
  await key('Enter');await shot('gap-'+lang);
  await hit('dive','pricing');assert.equal(await state(),'H');await has('.role',en?'Assumption':'假设');await shot('assumption-'+lang);
  await key('Escape');await hit('dive','bill');assert.equal(await state(),'U');
  await hit('return');await key('ArrowUp');await hit('dive','rowE');
  assert.equal(await el('.measureRow.lit').getAttribute('data-id'),'E');
  await hit('quote',0);await has('mark','310 ms');await key('Escape');await hit('return');
  await hit('plain');assert.equal(await el('.plain').textContent(),readFileSync(join(root,sample+'answer.txt'),'utf8'));await hit('plain');
  for(const sources of [[],['s1'],['s2'],['s1','s2']]){
    for(const s of sources){await hit('sources',null,'#title');await hit('sourceToggle',s,'dialog');}
    for(const id of ['q1','q2','q3']){
      await hit('choose',id);
      const expected=cli('show',sample+'work.json',id,...sources.flatMap(s=>['--without',s]));
      assert.equal(await state(),expected.effective.direction);
      await hit('inspect',null,'#aside');
      assert.deepEqual(JSON.parse(await el('#focusData').textContent()),expected);
      await has('dialog .command',sample+'work.json '+id);await key('Escape');
      if(id==='q2'&&sources.length===1&&sources[0]==='s1'){
        await el('.readingStatus').evaluate(()=>document.activeElement?.blur());
        assert.equal(await el('.measureRow').count(),0);await has('.offChart',en?'withheld':'试撤');await shot('withdraw-'+lang);
      }
    }
    if(sources.length)await hit('restore',null,'#aside');
  }
  await hit('choose','q2');await hit('dive','rowE');await hit('nodeToggle','rowE');
  assert.equal(await el('.medianLine').count(),0);
  await has('.incomplete',en?'paused':'试撤');
  await hit('restore',null,'#aside');await hit('return');
  await hit('examples',null,'#bar');await hit('practice');
  assert.equal(await state(),'P');await hit('task','q2');await el('[data-include="s1.6"]').check();await hit('previewTask');
  const prompt=await el('#prompt').inputValue();
  assert.ok(prompt.includes('310 ms'));assert.ok(!prompt.includes('235 ms')&&!prompt.includes('40%'));
  await key('Escape');await hit('examples',null,'#bar');await hit('switchDemo','library');
  await has('h1',en?'book':'投书');await hit('examples',null,'#bar');await hit('switchDemo','cache');
  const nonce=randomUUID();
  const text=nonce+' verified. <svg onload=alert(1)> is just text.';
  await paste(text);assert.equal(await el('#inputAnswer').inputValue(),text);await key('Escape');
  await has('h1',en?'cache':'缓存');
  await paste(text);await hit('create');
  assert.equal(await state(),'P');assert.equal(await el('svg[onload]').count(),0);await has('.statement',nonce);await fits();
  await ctx.close();log('desktop, CLI parity, scoped request, statement, counter, assumption, gap and direct paste',{lang});
}
async function touch(lang,w,h){
  const {ctx,p,el,hit,state,has,shot,fits,key}=await tab(lang,w,h);
  assert.equal(await state(),'R');await fits();
  const mark=await el('.row[aria-pressed=true] .badge').boundingBox();
  assert.ok(mark.y+mark.height<h,'selected counter must be visible');
  if(w===390)await shot('mobile-'+lang);
  await hit('chartRow','E');await has('.sourceText mark','240');await fits();await key('Escape');
  await hit('choose','q3');await hit('dive','pricing');assert.equal(await state(),'H');await fits();
  await hit('back');await hit('follow','q2','#aside');assert.equal(await state(),'R');
  await hit('sourceToggle','s1','#aside');assert.equal(await state(),'U');await fits();
  await hit('restore',null,'#aside');await hit('follow','q1','#aside');await has('.statement','40%');await fits();
  await hit('dive','middle');await hit('return');assert.equal(await p.evaluate(()=>document.activeElement.dataset.id),'q1');
  await hit('examples',null,w<=625?'#title':'#bar');await fits();await key('Escape');
  await ctx.close();log('narrow review',{lang,w,h});
}
try{
  log('offline browser, temporary profiles, clipboard intercepted',{chrome:browser.version()});
  for(const lang of ['en','zh'])await script(lang);
  for(const [w,h,lang] of [[390,844,'en'],[390,844,'zh'],[320,740,'en'],[320,740,'zh'],[768,1024,'zh'],[1024,768,'en']])await touch(lang,w,h);
  const x=await tab('zh',1280,800,'#en/q2?without=s1');await x.has('h1','cache');assert.equal(await x.state(),'U');await x.ctx.close();
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);log('complete',{errors,requests});
}catch(error){
  if(last&&!last.isClosed()){
    console.error(await last.locator('.error:visible').allTextContents(),errors);
    if(output)await last.screenshot({path:join(output,'failure.png')});
  }
  throw error;
}finally{await browser.close();}
