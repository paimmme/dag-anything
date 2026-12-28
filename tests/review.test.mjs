import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,existsSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as api from '../src/index.mjs';
import {render} from '../build.mjs';

const cli=fileURLToPath(new URL('../cli.mjs',import.meta.url));
function home(t){
  const dir=mkdtempSync(join(tmpdir(),'dag test # '));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const read=file=>readFileSync(join(dir,file),'utf8');
  const write=(file,obj)=>writeFileSync(join(dir,file),typeof obj==='string'?obj:JSON.stringify(obj),{flag:'wx'});
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'}));
  function reject(status,code,...args){
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,status,r.stderr);
    assert.equal(r.stdout,'');
    assert.equal(JSON.parse(r.stderr).code,code);
  }
  return {dir,read,write,run,reject};
}

test('replacement requires an existing source, and prior block IDs are not fresh permissions',async t=>{
  const {dir,read,write,run,reject}=home(t);
  write('claim.md','Admission costs five units.\nThe receipt arrives today.');
  write('desk.txt','First entry.\nA receipt follows a scan.');
  write('new.txt','Revised rules.\nUNAPPROVED_LINE\nA receipt follows a scan.');
  run('new','claim.md','base','--source','desk.txt');
  const before=run('blocks','base','--ref','s1');
  const first=run('show','base','q2','--save','pick.json');
  assert.equal(first.stateId,before.stateId);
  reject(2,'source_ref','change','base','s11','new.txt','bad','--expect','@pick.json');
  assert.equal(existsSync(join(dir,'bad')),false);
  const original=JSON.parse(read('base/state.json'));
  await assert.rejects(api.updateSource(original,'s11',{title:'missing',text:'extra'}),{code:'source_ref'});
  run('change','base','s1','new.txt','updated','--expect','@pick.json');
  const now=run('find','updated','UNAPPROVED_LINE','--ref','s1');
  assert.equal(before.items[1].id,now.items[0].block);
  assert.notEqual(now.stateId,first.stateId);
  const args=['ask','updated','q2','--include','s1.2','--out','never.json'];
  reject(3,'approval_required',...args);
  reject(3,'stale_ticket',...args,'--expect','@pick.json');
  assert.equal(existsSync(join(dir,'never.json')),false);
  const state=JSON.parse(read('updated/state.json'));
  await assert.rejects(api.request(state,'q2',['s1.2']),{code:'approval_required'});
  await assert.rejects(api.request(state,'q2',['s1.2'],'en',first.ticket),{code:'stale_ticket'});
  const fresh=run('show','updated','q2','--save','fresh.json');
  assert.equal(now.stateId,fresh.stateId);
  const ask=run('ask','updated','q2','--include','s1.3','--expect','@fresh.json');
  assert.equal(ask.selection,fresh.ticket);
  assert.doesNotMatch(JSON.stringify(ask),/UNAPPROVED_LINE/);
  assert.match(ask.prompt,/follows a scan/);
  reject(3,'wrong_target','ask','updated','q1','--expect','@fresh.json');
  assert.equal(JSON.parse(run('ask','updated','q2').prompt.split('\n').at(-1)).blocks.length,0);
});

test('the handoff index replays the selected head and cannot select later source bytes',async()=>{
  const seed=await api.create('This sign is green.',['Sign: green.']);
  const {ticket}=await api.focus(seed,'q1');
  const linked=await api.extend(seed,ticket,{ref:'s1',quote:'Sign: green.',relation:'supports'});
  const updated=await api.updateSource(linked.state,'s1',{title:'future.txt',text:'FUTURE_NOTICE'});
  const h=await api.handoff(linked.state,'q1');
  assert.equal(h.index,1);assert.equal(h.revision,2);
  const html=await render({data:updated.state,at:h.index});
  assert.doesNotMatch(html,/FUTURE_NOTICE|future\.txt/);
  const data=JSON.parse(html.match(/id="payload" type="application\/json">(.+?)<\/script>/s)[1]).data;
  assert.equal((await api.focus(data,'q1')).head,h.head);
  const stale=await api.focus(updated.state,linked.change.excerpt);
  assert.equal(stale.target.text,null);assert.equal(stale.canRequest,false);
  await assert.rejects(api.request(updated.state,linked.change.excerpt),{code:'stale_focus'});
});

test('literal finding ranks exact case and whitespace before pagination',t=>{
  const {write,run}=home(t);
  const input='hit\n'.repeat(55)+'🗂  HIT   done';
  write('data.txt',input);write('claim.txt','A line exists.');
  run('new','claim.txt','base','--source','data.txt');
  const hit=run('find','base',' HIT ','--limit','1');
  assert.equal(hit.total,1);assert.deepEqual(hit.items[0].exactStarts,[input.indexOf(' HIT ')]);
  assert.equal(hit.head,run('show','base','q1').head);
  assert.equal(run('find','base','Hit').total,0);
});

test('new nodes cannot shadow sources and the answer cannot be withdrawn as an external file',async t=>{
  const state=await api.create('Claim.',['Report.']);
  const task=await api.request(state,'q1',['s1.1']);
  for(const id of ['a','s1','s11','s999999']){
    const reply={version:'dag-proposal/2',ticket:task.job.ticket,author:'fixture',edits:[{id:'q1',needs:id}],
      add:[{id,kind:'evidence',text:'Report.',cite:['s1.1']}],links:[]};
    await assert.rejects(api.submit(state,task,reply),{code:'reserved_source_id'});
  }
  const {write,reject}=home(t);write('work.json',state);
  await assert.rejects(api.focus(state,'q1',{without:['a']}),{code:'unknown_withdrawal'});
  reject(2,'without','show','work.json','q1','--without','a');
  assert.equal(state.events.length,0);
});

test('an event digest prevents replaying a display number as the next index',t=>{
  const {run,dir,write,reject}=home(t);
  const before=JSON.parse(readFileSync(new URL('../examples/cache/en/work.json',import.meta.url),'utf8'));
  write('case.json',before);
  const h=run('handoff','case.json','q2','--at','1');
  assert.equal(h.index,1);
  for(const cmd of ['report','export']){
    reject(3,'revision_mismatch',cmd,'case.json','--at',String(h.revision),'--expect-head',h.head,'--out','mistake');
    assert.equal(existsSync(join(dir,'mistake')),false);
  }
  const expected=run('export','case.json','--at',String(h.index),'--expect-head',h.head);
  assert.equal(expected.nodes.some(n=>n.id==='pricing'),false);
});
