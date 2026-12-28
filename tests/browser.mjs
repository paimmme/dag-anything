import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const output=process.argv[2]?resolve(process.argv[2]):null;
const root=fileURLToPath(new URL('../',import.meta.url)),stage=mkdtempSync(join(tmpdir(),'dag-view-'));
if(output)mkdirSync(output,{recursive:true});
const file=(name,raw)=>writeFileSync(join(stage,name),raw);
const save=(name,raw)=>{if(output)writeFileSync(join(output,name),raw);};
const cli=(...args)=>execFileSync(process.execPath,[join(root,'cli.mjs'),...args],{cwd:stage,encoding:'utf8'});
const run=(...args)=>JSON.parse(cli(...args));
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--disable-background-networking','--no-first-run']});
const remote=[],errors=[];
let active;
const log=(name,detail={})=>console.log(JSON.stringify({name,...detail}));
async function tab(width=1440,height=945,hash=''){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<600,offline:true,acceptDownloads:true,locale:'zh-CN'});
  const p=active=await ctx.newPage();p.setDefaultTimeout(4200);
  p.on('pageerror',err=>{errors.push(err.message);console.error(err);});
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))remote.push(r.url());});
  p.on('dialog',d=>d.accept());
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.clip=text;}}}));
  const at=s=>p.locator(s);
  const act=(a,id)=>'[data-act="'+a+'"]'+(id===undefined?'':'[data-id="'+id+'"]');
  const wait=async()=>{await at('[aria-busy=true]').waitFor({state:'detached'});};
  async function hit(a,id,parent=''){
    const el=at(parent+' '+act(a,id)).filter({visible:true}).first();
    await(width<600?el.tap():el.click());await wait();
  }
  const has=async(s,t)=>{const value=await at(s).first().innerText();assert.ok(value.includes(t),s+' missing '+t+' in '+value.slice(0,300));};
  const fits=async()=>{
    const bad=await p.evaluate(()=>[...document.querySelectorAll('body,main,.top,#nav,.log,#aside,#sentences,.row,.statusHead,.edge,.panelTop,.nodeTools,dialog,.measure,.command,.sourceText,#foot')].filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+2).map(e=>[e.id||e.className,e.clientWidth,e.scrollWidth]));
    assert.deepEqual(bad,[],width+' overflow '+JSON.stringify(bad));
  };
  const shot=async name=>{
    if(!output)return;
    await p.mouse.move(1,1);
    await at('#toast').waitFor({state:'hidden'});
    await p.screenshot({path:join(output,name+'.png'),animations:'disabled',fullPage:width<600});
  };
  const load=async url=>{await p.goto(url);await at('.readingStatus').waitFor();await wait();};
  const open=async name=>{await hit('open');await at('[data-file=open]').setInputFiles(join(stage,name));await at('dialog[open]').waitFor({state:'hidden'});await wait();};
  const download=async a=>{
    const [dl]=await Promise.all([p.waitForEvent('download'),hit(a,undefined,'#dialog')]);
    return readFileSync(await dl.path(),'utf8');
  };
  const direction=()=>at('.readingStatus').getAttribute('data-direction');
  const copy=()=>p.evaluate(()=>window.clip);
  await load(pathToFileURL(join(root,'index.html')).href+hash);
  return {ctx,p,at,act,hit,has,wait,fits,shot,load,open,download,direction,copy};
}
async function compare(){
  const {ctx,p,hit,has,load,fits,shot,at,direction,download,copy}=await tab(1440,945,'#zh/library/q2');
  const input=join(root,'examples/zh/work.json');
  await has('h1','投书');await fits();await shot('01-entry');
  await hit('lang');await has('h1','book');await fits();await shot('02-en');await hit('lang');
  for(const [ids,code] of [[[],'SRU'],[['s1'],'SUU'],[['s2'],'SRU'],[['s1','s2'],'UUU']]){
    for(const key of ids) {await hit('sources',undefined,'#lower');await hit('sourceToggle',key,'#dialog');}
    for(const [i,id] of ['q1','q2','q3'].entries()){
      await hit('choose',id);
      const args=ids.flatMap(k=>['--without',k]);
      const expected=run('show',input,id,...args);
      assert.equal(await direction(),code[i]);
      await hit('inspect',undefined,'#aside');
      const result=JSON.parse(await at('#focusData').textContent());
      assert.deepEqual(result,expected);
      await hit('copyFocus');assert.deepEqual(JSON.parse(await copy()),expected);
      await hit('close');
      await hit('export');const record=JSON.parse(await download('handoff'));await hit('close');
      assert.deepEqual(record,run('handoff',input,id,...args));
      log('view = CLI = handoff',{id,ids,direction:result.effective.direction,active:result.sideSummary.activeCounters});
    }
    if(ids.length)await hit('restore');
  }
  await hit('choose','q2');await hit('dive','scan');await hit('quote',0);await has('.sourceText mark','次日');await hit('close');
  await hit('export');assert.deepEqual(JSON.parse(await download('handoff')),run('handoff',input,'q2','--branch','scan'));await hit('close');
  await hit('return');assert.equal(await p.evaluate(()=>document.activeElement.dataset.id),'q2');
  await hit('sourceToggle','s1','#aside');await hit('export');
  const data=await download('json');file('desk.json',data);save('desk.json',data);
  await hit('export');const local=await download('html');file('saved.html',local);
  async function checkReport(name){
    await load(pathToFileURL(join(stage,name)).href);
    await p.setViewportSize({width:320,height:740});
    await hit('help',undefined,'#foot');
    await at('dialog .guide details summary').click();
    assert.equal(await at('dialog .guide pre').textContent(),readFileSync(join(root,'LICENSE.md'),'utf8'));
    await fits();await p.keyboard.press('Escape');
    await p.setViewportSize({width:1440,height:945});
  }
  await checkReport('saved.html');
  assert.equal(await direction(),'U');
  cli('report','desk.json','--out','carried.html');
  await checkReport('carried.html');
  log('MIT notice in browser and CLI reports at 320px');
  assert.equal(await direction(),'U');await hit('restore');assert.equal(await direction(),'R');
  await hit('history');await hit('version',0);
  await hit('export');const prior=await download('html');
  assert.equal(JSON.parse(prior.match(/id="payload" type="application\/json">(.+?)<\/script>/s)[1]).data.book.events.length,0);
  log('branch, parent focus, workspace, HTML, report and historical export');
  await ctx.close();
}
async function fresh(){
  const {p,ctx,at,hit,has,open,shot,fits,copy,download,direction}=await tab(1340,900,'#en');
  const answer='Visitors can enter after closing. A second claim belongs elsewhere.';
  const rule='Entry is allowed only before closing.';
  const other='Separate source marker: MARIGOLD_9.';
  await hit('new');await at('#inputAnswer').fill(answer);
  for(const item of [rule,other]){await hit('moreInput');await at('.materialInput textarea').last().fill(item);}
  await hit('create');await hit('task','q1');await at('[data-include="s1.1"]').check();await hit('previewTask');
  const prompt=await at('#prompt').inputValue();
  assert.ok(prompt.includes(rule)&&!prompt.includes('MARIGOLD')&&!prompt.includes('belongs elsewhere')&&!prompt.includes('source-2.txt'));
  await hit('copyTask');assert.equal(await copy(),prompt);
  const request=JSON.parse(await download('saveTask'));save('scoped.json',JSON.stringify(request));
  assert.equal(request.prompt,prompt);
  const proposal={version:'dag-proposal/2',ticket:request.job.ticket,author:'fixture',edits:[{id:'q1',needs:'entry'}],
    add:[{id:'entry',kind:'evidence',text:rule,cite:['s1.1']}],links:[]};
  await at('#reply').fill('{"broken":');await hit('previewReply');await has('.error','invalid_json');
  await at('#reply').fill(JSON.stringify(proposal));await hit('previewReply');await has('#dialog','unverified');await hit('adopt');
  await has('.readingStatus','before');assert.equal(await direction(),'S');await shot('03-risk');
  await hit('reopen','q1');await at('#reopenWhy').fill('Timing reversed.');await hit('commitReopen');
  await hit('judge','q1');await at('#mode').selectOption('counter');await at('[name=part][value="s1.1"]').check();
  await at('#reason').fill('Only before closing is permitted.');await hit('confirmNote');assert.equal(await direction(),'R');
  await hit('dive','entry');await hit('return');
  await hit('sources',undefined,'#lower');await hit('maintain','s1','#dialog');
  await at('#sourceText').fill('Withdrawn.\n'+rule+'\n'+rule);await hit('replace');
  assert.equal(await direction(),'U');await hit('stale');await has('#dialog','2 matches');await shot('04-stale');await hit('close');
  await hit('export');file('edited.json',await download('json'));
  await open('edited.json');assert.equal(await direction(),'U');await fits();
  assert.equal(run('state','edited.json').targets[0].direction,'U');
  log('fresh text, scoped task, bad JSON, timing warning, correction, source revision and reopen');
  await ctx.close();
}
async function size(w,h){
  const {p,ctx,at,hit,has,fits,shot}=await tab(w,h,'#zh/library/q2');
  await fits();await hit('dive','scan');await fits();await hit('return');
  await hit('lang');await fits();await has('h1','book');
  if(w===390)await shot('05-mobile');
  await at('.row[aria-pressed=true]').focus();await p.keyboard.press('ArrowDown');await has('.statement','half');
  await hit('export');await fits();await hit('close');await hit('new');await fits();await hit('close');
  log('viewport',{w,h});await ctx.close();
}
try{
  log('offline, temporary profile, clipboard intercepted',{chrome:browser.version()});
  await compare();await fresh();
  for(const [w,h] of [[390,844],[320,740],[768,1024],[1024,768]])await size(w,h);
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  log('complete',{errors,remote});
}catch(e){
  console.error(errors,(await active.locator('body').innerText()).slice(-1200));
  if(output)await active.screenshot({path:join(output,'failed.png')});
  throw e;
}finally{await browser.close();rmSync(stage,{recursive:true,force:true});}
