import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,existsSync,readFileSync,writeFileSync,rmSync,symlinkSync,copyFileSync,renameSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import * as api from '../src/index.mjs';
import * as lens from '../src/lens.mjs';
import {render} from '../build.mjs';
import {example} from '../examples/generate.mjs';
import {revise} from '../runtime/engine/src/index.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const article=join(root,'examples/en/work.json');
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const read=path=>readFileSync(path,'utf8');
function workspace(t){
  const dir=mkdtempSync(join(tmpdir(),'review 中文 '));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const file=f=>join(dir,f);
  const run=(status,...args)=>{
    const r=spawnSync(process.execPath,[join(root,'cli.mjs'),...args],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,status,JSON.stringify(args)+r.stderr.slice(0,300));
    if(status===2||status===3){
      assert.equal(r.stdout,'');
      return JSON.parse(r.stderr);
    }
    assert.equal(r.stderr,'');
    return r.stdout?JSON.parse(r.stdout):null;
  };
  return {dir,file,run};
}
test('new work builds from a real path and an absolute directory alias',async t=>{
  const {file,dir}=workspace(t);
  const base=file('package');
  mkdirSync(base);
  // Node 22 on Windows can misencode Unicode paths in recursive cpSync.
  const inputs=read(join(root,'tools/files.txt')).trimEnd().split('\n').filter(name=>
    /^(?:src|runtime|ui|examples)\//u.test(name)||['build.mjs','LICENSE.md','package.json'].includes(name));
  assert.ok(inputs.includes('src/lens.mjs'));
  for(const name of inputs){
    const source=join(root,name),target=join(base,name);
    mkdirSync(dirname(target),{recursive:true});
    copyFileSync(source,target);
    assert.deepEqual(readFileSync(target),readFileSync(source),name);
  }
  const alias=file('project alias');
  symlinkSync(base,alias,'junction');
  for(const [i,cwd] of [base,alias].entries()){
    const r=spawnSync(process.execPath,[join(cwd,'build.mjs')],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/index.html/);
    assert.equal(read(join(base,'index.html')),read(join(root,'index.html')));
    renameSync(join(base,'index.html'),file('result-'+i));
  }
  for(const lang of ['en','zh'])assert.deepEqual(await example(lang),json(join(root,'examples',lang,'work.json')));
});
test('output flags and version selectors are canonical and never fall back to stdout',t=>{
  const {file,run}=workspace(t);
  writeFileSync(file('kept'),'reserved');
  for(const [cmd,args] of [['state',[]],['handoff',['q2']],['report',[]],['export',[]],['list',[]],['show',['q2']],['ticket',['q2']],['check',[]]]){
    for(const bad of ['', '1e0','01','-1','0.0',' ','+1']){
      run(2,cmd,article,...args,'--at',bad,'--out','unwanted');
    }
    run(2,cmd,article,...args,'--out','');
    run(2,cmd,article,...args,'--out','kept','--out','second');
    run(2,cmd,article,...args,'--at','0','--at','1');
  }
  run(2,'show',article,'q1','--out','x','--save','y');
  run(2,'state',article,'--out=   ');
  run(3,'report',article,'--out','kept');
  for(const name of ['x','y','second','unwanted'])assert.equal(existsSync(file(name)),false);
  assert.equal(read(file('kept')),'reserved');
  assert.equal(run(0,'state',article,'--at','0').index,0);
});
test('only the selected claim and allowed passage enter a task, including after a prior edit',async()=>{
  const lines=Array.from({length:120},(_,i)=>i===45?'Store opens after midnight.':'Other claim '+(i+1)+'.');
  const state=await api.create({title:'secret-project',text:lines.join('\n')},[
    {title:'hidden-title',text:'Open only before midnight.\nSame-file adjacent sentence.'},
    {title:'hidden-other',text:'Unrelated source.'}]);
  const bare=await api.request(state,'q46');
  assert.ok(!bare.prompt.includes('before midnight'));
  const req=await api.request(state,'q46',['s1.1'],'en');
  const body=JSON.parse(req.prompt.split('\n').at(-1));
  assert.deepEqual(body.focus,[{id:'q46',text:lines[45]}]);
  assert.deepEqual(body.blocks,[{id:'s1.1',text:'Open only before midnight.'}]);
  const forbidden=/Other claim|secret-project|hidden-title|hidden-other|Unrelated source|Same-file adjacent/;
  assert.doesNotMatch(JSON.stringify(req),forbidden);
  for(const items of [['s3.1'],['a.2'],['@q1'],['s1.1','s1.1']])await assert.rejects(api.request(state,'q46',items));
  const proposal={version:'dag-proposal/2',author:'fixture',ticket:req.job.ticket,edits:[{id:'q46',stop:'gap',note:'Conflicting rule.'}],
    add:[{id:'rule',kind:'evidence',text:'Open only before midnight.',cite:['s1.1']}],links:[{from:'rule',to:'q46',rel:'contradicts',note:'Timing reversal.'}]};
  await assert.rejects(api.submit(state,req,{...proposal,add:[{...proposal.add[0],cite:['s2.1']}]}),{code:'outside_window'});
  await assert.rejects(api.submit(state,{...req,prompt:req.prompt+'!'},proposal),{code:'task_mismatch'});
  const modified=structuredClone(req);modified.job.include.push('s2.1');
  await assert.rejects(api.submit(state,modified,proposal),{code:'task_mismatch'});
  const result=await api.submit(state,req,proposal);
  const next=result.state;
  const changes=lens.audit(await lens.load(next)).targets.filter(t=>t.direction!=='P');
  assert.deepEqual(changes.map(t=>t.id),['q46']);
  for(const without of [[],['s1']]){
    const hand=await api.handoff(next,'q46',{without,branch:'rule'});
    assert.doesNotMatch(JSON.stringify(hand),forbidden);
    assert.equal(hand.dependencies.nodes[0].direction,without.length?'U':'R');
    assert.equal(hand.branch.target,'rule');
  }
  await assert.rejects(api.handoff(next,'q46',{branch:'q47'}),{code:'unrelated_branch'});
  await assert.rejects(api.submit(next,req,proposal),{code:'stale_ticket'});
  const another=await api.request(next,'q48',['s1.1']);
  assert.ok(!another.prompt.includes('q46'));
});
test('truth unassessed, before/after reversal flagged, uncertainty and conflict are distinct',async()=>{
  const quote='Access only before sunset.';
  for(const [claim,review] of [['Access before sunset.',false],['Access after sunset.',true],['日落之后才可进入。',true]]){
    const b=await api.create(claim,[quote]);
    const linked=(await api.extend(b,(await api.focus(b,'q1')).ticket,{relation:'supports',ref:'s1',quote})).state;
    const m=await lens.load(linked),focus=await api.focus(linked,'q1');
    assert.equal(focus.effective.direction,'S');assert.equal(focus.effective.review,review);
    for(const item of [focus,lens.audit(m),await api.handoff(linked,'q1'),await api.list(linked)]){
      assert.equal(item.semanticReview,'not_assessed');assert.equal(item.truth,'not_checked');
    }
    assert.equal(lens.signal(m,'q1').review,review);
    assert.equal((await api.handoff(linked,'q1')).dependencies.nodes[0].review,review);
    if(review)assert.match(lens.signal(m,'q1').reviewHint,/before/);
  }
});
test('full through-revision HTML retains simulated withdrawals but excludes later sources and notes',async()=>{
  const before=json(article);
  const changed=await revise(before,'s1',{title:'FUTURE_TITLE',text:'FUTURE_TEXT'});
  const v=await lens.load(changed,3);
  const simulated=lens.activeView(v,['s1']);
  const data=lens.save(simulated,'q2');
  data.layers[4].notes.push({row:0,tag:'保留',body:'FUTURE_NOTE'});
  const html=await render({data});
  assert.doesNotMatch(html,/FUTURE_TITLE|FUTURE_TEXT|FUTURE_NOTE/);
  const payload=JSON.parse(html.match(/id="payload" type="application\/json">(.+?)<\/script>/s)[1]);
  const m=await lens.load(payload.data);
  assert.equal(m.book.events.length,3);
  assert.equal(lens.signal(m,'q2').direction,'U');
  assert.equal(lens.signal(lens.simulate(m,lens.empty()),'q2').direction,'R');
  const raw=await render({data:changed,at:0});
  assert.doesNotMatch(raw,/FUTURE_TITLE|FUTURE_TEXT/);
});
test('CSP and escaping, tamper checks, duplicate JSON keys and unsafe data rejection',async()=>{
  const msg='</script><img src=x onerror=alert(1)>';
  const b=await api.create(msg);
  const page=await render({data:b});
  assert.ok(!page.includes(msg));assert.ok(page.includes('\\u003c/script>'));
  assert.match(page,/connect-src 'none'/);assert.doesNotMatch(page,/script src=|data:font/);
  assert.throws(()=>lens.parse('{"x":0,"\\u0078":1}'),{code:'duplicate_key'});
  b.seed.sources[0].text+='!';
  await assert.rejects(lens.load(b),{code:'hash_mismatch'});
});
