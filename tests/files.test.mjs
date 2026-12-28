import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,copyFileSync,symlinkSync,existsSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import * as api from '../src/index.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const cli=join(root,'cli.mjs');
const q='试验读数 8。';
function isolate(t) {
  const dir=mkdtempSync(join(tmpdir(),'DAG 临时 繁體🚲 '));
  t.after(()=>rmSync(dir,{recursive:true}));
  return dir;
}
function call(dir,args,code=0,input='',locale='C'){
  const p=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',input,env:{...process.env,LANG:locale,LC_ALL:locale}});
  assert.equal(p.status,code,args.join(' ')+' '+p.stderr);
  assert.equal(code===0?p.stderr:p.stdout,'');
  const text=code===0?p.stdout:p.stderr;
  assert.equal(text.trimEnd().split('\n').length,1);
  return JSON.parse(text);
}
function init(dir) {
  writeFileSync(join(dir,'记录 二.txt'),'\ufeff🧭\r\n'+q);
  call(dir,['new','-','第一版','--source','记录 二.txt'],0,'读数是 8。需核对仪表。');
}
const add=(out='第二版')=>['add','第一版','-',out,'--ref','s1','--relation','supports','--quote',q];
const caseFiles=['state.json','review.html','receipt.json'];
function tree(dir,leaf) {
  return caseFiles.map(file=>createHash('sha256').update(readFileSync(join(dir,leaf,file))).digest('hex'));
}

test('new/list/show/add/verify round trip via stdin, named selection and native import',t=>{
  const dir=isolate(t); init(dir);
  const old=tree(dir,'第一版');
  const view=call(dir,['show','第一版','q1','--save','查看 .json']);
  assert.ok(view.url.endsWith('#q1'));
  assert.equal(view.ticket.length,67);
  assert.equal(call(dir,['list','第一版','--offset','1','--limit','1']).items[0].id,'q2');
  const args=add();
  args[2]='@查看 .json';
  const result=call(dir,args);
  assert.equal(result.change.id,'q1');
  assert.deepEqual(result.change.span,[5,12]);
  assert.equal(result.semanticReview,'not_assessed');
  const state=JSON.parse(readFileSync(join(dir,'第二版/state.json')));
  assert.equal(state.version,'dag-work/2');
  assert.equal(state.seed.sources[0].text,'读数是 8。需核对仪表。');
  assert.equal(state.seed.sources[1].text,'\ufeff🧭\r\n'+q);
  assert.equal(call(dir,['verify','第二版','--parent','第一版']).integrity,'pass');
  assert.deepEqual(old,tree(dir,'第一版'));
  const targets=call(dir,['list','第二版']);
  assert.equal(targets.targetDirections.S,1);
  assert.equal(targets.allDirections.S,2);
  const raw=readFileSync(join(dir,'第二版/state.json'));
  call(dir,['import','第二版/state.json','导入副本']);
  assert.deepEqual(readFileSync(join(dir,'导入副本/state.json')),raw);
  assert.equal(call(dir,['find','导入副本','读数']).items[0].exactStarts[0],7);
  const unchanged=call(dir,['verify','导入副本']);
  assert.equal(unchanged.parent,'none');
  assert.equal(unchanged.truth,'not_checked');
  const inverted=call(dir,['show','第二版','q1','--without','s1']);
  assert.equal(inverted.effective.direction,'U');
  assert.equal(inverted.ticket,null);
  assert.equal(inverted.nodes[1].text,null);
  assert.ok(inverted.url.endsWith('#q1?without=s1'));
  assert.equal(call(dir,['add','第二版','-','不写','--ref','s1','--relation','supports','--quote',q],3,JSON.stringify(inverted)).error,'read_only');
  assert.equal(call(dir,['add','第二版',view.ticket,'不写','--ref','s1','--relation','supports','--quote',q],3).error,'stale_ticket');
  assert.equal(existsSync(join(dir,'不写')),false);
});

test('two processes race for a fresh path, one owns the receipt; separate paths form two legal branches',async t=>{
  const dir=isolate(t);init(dir);
  const sel=call(dir,['show','第一版','q1']);
  const before=tree(dir,'第一版');
  const launch=async()=>{
    const p=spawn(process.execPath,[cli,...add()],{cwd:dir});
    let stdout='',stderr='';
    p.stdout.setEncoding('utf8').on('data',d=>stdout+=d);
    p.stderr.setEncoding('utf8').on('data',d=>stderr+=d);
    const wait=once(p,'close');
    p.stdin.end(JSON.stringify(sel));
    const [status]=await wait;
    assert.equal(status?stdout:stderr,'');
    return {status,body:JSON.parse(stdout||stderr)};
  };
  const outcomes=await Promise.all([launch(),launch()]);
  assert.deepEqual(outcomes.map(r=>r.status).sort(),[0,3]);
  assert.equal(outcomes.find(r=>r.status===3).body.error,'EEXIST');
  const old=call(dir,['verify','第二版','--parent','第一版']);
  assert.equal(old.receipt,outcomes.find(r=>r.status===0).body.receipt);
  const args=add('另一分支');args[7]='contradicts';
  const other=call(dir,args,0,JSON.stringify(sel));
  assert.notEqual(other.head,old.head);
  assert.equal(call(dir,['verify','第二版','--parent','另一分支'],4).error,'integrity');
  assert.deepEqual(tree(dir,'第一版'),before);
});

test('input and integrity errors are distinct and no command silently overwrites an existing path',t=>{
  const dir=isolate(t);init(dir);
  const hashes=tree(dir,'第一版');
  for (const [args,wanted,code,input] of [
    [['import','-','x'],'invalid_json',2,'{'],
    [['import','-','x'],'invalid_json',2,'\x60\x60\x60json\n{}\n\x60\x60\x60'],
    [['import','-','x'],'duplicate_key',2,'{"x":1,"x":2}'],
    [['new','-','x'],'utf8',2,Buffer.of(255)],
    [['new','-','x'],'text',2,'   '],
    [['new','-','x'],'file_size',2,Buffer.alloc(1000001,65)],
    [['new','https://example.invalid/','x'],'path',2],
    [['new','.','x'],'file_type',2],
    [['new','-','第一版'],'EEXIST',3,'新内容'],
    [['show','第一版','q1','--depth','1','--depth','2'],'duplicate_flag',2],
    [['show','第一版','q1','--depth','999'],'depth',2],
    [['list','第一版','--offset','1.5'],'integer',2],
    [['show','第一版','q1','--save','第一版/bad.json'],'nested_case',2],
    [['show','第一版','q9'],'unknown_target',2],
    [['add','第一版','-','x','--ref','s1','--relation','supports','--quote',q],'invalid_json',2,'}']
  ]) {
    const error=call(dir,args,code,input);
    assert.equal(error.error,wanted);
    assert.equal(error.exit,code);
  }
  assert.equal(existsSync(join(dir,'x')),false);
  assert.deepEqual(tree(dir,'第一版'),hashes);
  symlinkSync(join(dir,'记录 二.txt'),join(dir,'alias'));
  assert.equal(call(dir,['new','alias','x'],2).error,'file_type');
  mkdirSync(join(dir,'未完成'));
  assert.equal(call(dir,['verify','未完成'],4).error,'integrity');
  for (const name of caseFiles) {
    const leaf='copy-'+name,folder=join(dir,leaf);
    mkdirSync(folder);
    for(const member of caseFiles)copyFileSync(join(dir,'第一版',member),join(folder,member));
    assert.deepEqual(tree(dir,leaf),hashes);
    writeFileSync(join(folder,name),readFileSync(join(folder,name),'utf8')+' ');
    assert.equal(call(dir,['verify',folder],4).error,'integrity');
  }
});

test('ask and apply exchange task files without copying a graph; invalid response never creates a directory',t=>{
  const dir=isolate(t);init(dir);
  const task=call(dir,['ask','第一版','q1','--include','s1.2','--save','task.json']);
  assert.equal(task.job.ticket.length,24);
  assert.ok(!Object.hasOwn(task,'ticket'));
  const bad=call(dir,['apply','第一版','task.json','-','坏版'],2,'{bad');
  assert.equal(bad.kind,'input_error');
  assert.ok(!existsSync(join(dir,'坏版')));
  const response={version:'dag-proposal/2',author:'fixture',ticket:task.job.ticket,
    edits:[{id:'q1',needs:'measurement'}],add:[{id:'measurement',kind:'observation',text:q,cite:['s1.2']}],links:[]};
  const next=call(dir,['apply','第一版','task.json','-','已提交'],0,JSON.stringify(response));
  assert.equal(next.events,1);
  assert.equal(call(dir,['apply','已提交','task.json','-','重复'],3,JSON.stringify(response)).error,'stale_ticket');
  const view=call(dir,['show','已提交','q1']);
  const result=call(dir,['reopen','已提交','-','重审','--reason','核对取样时间'],0,JSON.stringify(view));
  assert.equal(result.events,2);
  assert.deepEqual(result.change.eventTypes,['recheck']);
  const b=JSON.parse(readFileSync(join(dir,'重审/state.json')));
  return api.focus(b,'q1').then(f=>assert.equal(f.canRequest,true));
});
