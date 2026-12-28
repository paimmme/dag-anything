import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {win32,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkLocal,inDirectory} from '../src/paths.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(readFileSync(join(root,'package.json')));
const run=(args,options={})=>spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',...options});
const cli=(args,options)=>run([join(root,'cli.mjs'),...args],options);
const read=name=>readFileSync(join(root,name),'utf8');

test('local CLI exposes a version, has no lifecycle hooks and keeps its public module surface',()=>{
  for(const arg of ['--version','-v']){
    const result=cli([arg]);
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{name:pkg.name,version:pkg.version,node:process.version});
    assert.equal(result.stderr,'');
  }
  assert.equal(cli(['--version','extra']).status,2);
  assert.equal(pkg.private,true);
  assert.equal(pkg.license,'MIT');
  assert.equal(pkg.author,'paimmme');
  assert.deepEqual(Object.keys(pkg.exports).sort(),['.','./files']);
  assert.equal(pkg.bin['dag-anything'],'cli.mjs');
  assert.ok(!pkg.files.some(p=>/^(?:\.|tests\/|tools\/)|[*?]/u.test(p)));
  assert.ok(!Object.keys(pkg.scripts).some(s=>/install|prepare|pack|publish/u.test(s)));
});

test('the standalone reader and a generated report carry the same MIT text',async()=>{
  const {render}=await import('../build.mjs');
  const license=read('LICENSE.md');
  assert.ok(license.startsWith('MIT License\n\nCopyright (c) 2026 paimmme\n'));
  const data=JSON.parse(read('examples/en/work.json'));
  const report=await render({data,id:'q2',lang:'en'});
  for(const page of [read('index.html'),report]){
    assert.ok(page.includes('<template id="project-license">'+license+'</template>'));
    assert.equal(page.split(license).length,2);
  }
});

test('the public file adapter works from stdin and does not rebuild the reader on import',()=>{
  const source=read('index.html');
  const result=run(['--input-type=module','-'],{
    input:"import {verify} from './src/files.mjs';console.log(typeof verify);"
  });
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout.trim(),'function');
  assert.ok(source===read('index.html'));
});

test('bad JSON and duplicate keys do not echo their payloads into CLI diagnostics',()=>{
  const marker='SYNTHETIC_ONLY';
  for(const [input,code] of [[marker,'invalid_json'],['{"'+marker+'":0,"'+marker+'":1}','duplicate_key']]){
    const result=cli(['import','-','ignored'],{input});
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
    assert.equal(JSON.parse(result.stderr).code,code);
    assert.ok(!result.stderr.includes(marker));
  }
});

test('local path checks cover Windows devices, streams, UNC and case-insensitive containment',()=>{
  for(const candidate of ['https://example.invalid','file:///input','','   ']){
    assert.throws(()=>checkLocal(candidate,true),{code:'path'});
  }
  for(const candidate of ['\\\\server\\share\\note','\\\\?\\C:\\note','C:relative.txt','c:\\a\\NUL.txt','./COM1.log','aux','file.txt:note','Z:/prn.1']){
    assert.throws(()=>checkLocal(candidate,true),{code:'path'});
  }
  for(const candidate of ['C:\\记录 2\\日志.txt','D:/目录/结果.md','COM10.md','..\\note.txt','-']) checkLocal(candidate,true);
  assert.equal(inDirectory('C:\\Case','c:\\CASE',win32),true);
  assert.equal(inDirectory('C:\\Case','c:\\CASE\\d',win32),true);
  assert.equal(inDirectory('C:\\Case','C:\\Case-A',win32),false);
  assert.equal(inDirectory('C:\\Case','D:\\Case',win32),false);
  checkLocal('file:note',false);
});

test('the checkout gate catches stale outputs and refuses a policy change even on explicit refresh',t=>{
  const dir=mkdtempSync(join(tmpdir(),'gate # 中文 '));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const files=read('tools/files.txt').trimEnd().split('\n');
  const file=p=>join(dir,p);
  for(const name of [...files,'SHA256SUMS']){
    mkdirSync(dirname(file(name)),{recursive:true});
    cpSync(join(root,name),file(name));
  }
  const checked=(...args)=>run(['tools/check.mjs',...args],{cwd:dir});
  const initial=checked();
  assert.equal(initial.status,0,initial.stderr);
  const stale=read('index.html')+'\n<!-- stale -->\n';
  writeFileSync(file('index.html'),stale);
  const bad=checked();
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/Stale index.html/);
  assert.ok(readFileSync(file('index.html'),'utf8')===stale);
  writeFileSync(file('index.html'),read('index.html'));
  for(const patch of [{private:false},{license:'Apache-2.0'},{author:'other'}]){
    writeFileSync(file('package.json'),JSON.stringify({...pkg,...patch}));
    assert.equal(checked('--refresh').status,1);
  }
  writeFileSync(file('package.json'),read('package.json'));
  writeFileSync(file('LICENSE.md'),read('LICENSE.md').replace('paimmme','other'));
  const replaced=checked('--refresh');
  assert.equal(replaced.status,1);
  assert.match(replaced.stderr,/Review the MIT notice/);
  writeFileSync(file('LICENSE.md'),read('LICENSE.md'));
  writeFileSync(file('examples/en/work.json'),read('examples/en/work.json')+' ');
  const mismatch=checked('--refresh');
  assert.equal(mismatch.status,1);
  assert.match(mismatch.stderr,/Stale examples\/en/);
  assert.equal(readFileSync(file('SHA256SUMS'),'utf8'),read('SHA256SUMS'));
  assert.equal(existsSync(file('SHA256SUMS.next')),false);
});

test('known local outputs cannot be approved by editing release inventories',t=>{
  const dir=mkdtempSync(join(tmpdir(),'review policy '));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=read('tools/files.txt').trimEnd().split('\n');
  const file=key=>join(dir,key);
  for(const key of [...source,'SHA256SUMS']){
    mkdirSync(dirname(file(key)),{recursive:true});
    cpSync(join(root,key),file(key));
  }
  const refresh=()=>run(['tools/check.mjs','--refresh'],{cwd:dir});
  const initial=read('SHA256SUMS');
  const list=(...extra)=>writeFileSync(file('tools/files.txt'),[...source,...extra].sort().join('\n')+'\n');
  const npm=(...extra)=>writeFileSync(file('package.json'),JSON.stringify({...pkg,files:[...pkg.files,...extra].sort()},null,2)+'\n');
  function rejected(scope){
    const p=refresh();
    assert.equal(p.status,1);
    assert.match(p.stderr,new RegExp('Private local input in '+scope+' inventory'));
    assert.equal(readFileSync(file('SHA256SUMS'),'utf8'),initial);
    assert.ok(!existsSync(file('SHA256SUMS.next')));
  }
  for(const path of ['docs/review.studio.json','docs/review.desk.json','docs/review.html',
    'docs/request.json','docs/handoff.json','docs/receipt.json','docs/state.json',
    'docs/focus-q2.json','docs/focus-input.json','docs/work.json','examples/other/WORK.json',
    'docs/review.studio-2.json','notes.LOCAL/data.md','docs/README.local.md','docs/.env']){
    mkdirSync(dirname(file(path)),{recursive:true});
    writeFileSync(file(path),'{}\n');
    list(path);npm(path);
    rejected('release');
  }
  list();npm('docs/review.studio.json');rejected('npm');
  npm();
  writeFileSync(file('tools/repo-only.txt'),'notes/review.studio.json\n');
  rejected('repository');
  writeFileSync(file('tools/repo-only.txt'),'CONTRIBUTING.md\n');
  let ordinary='docs/workflow.json';
  for(let n=1;source.includes(ordinary)||pkg.files.includes(ordinary);n++)ordinary='docs/workflow-'+n+'.json';
  writeFileSync(file(ordinary),'{}\n');
  list(ordinary);npm(ordinary);
  const good=refresh();
  assert.equal(good.status,0,good.stderr);
  assert.ok(readFileSync(file('SHA256SUMS'),'utf8').includes('  '+ordinary+'\n'));
});
