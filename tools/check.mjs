import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,lstatSync,writeFileSync,existsSync,renameSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,relative,sep} from 'node:path';
import {render} from '../build.mjs';
import {example} from '../examples/generate.mjs';
import {cacheExample} from '../examples/cache/generate.mjs';
import {figure} from './figure.mjs';

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const read=name=>readFileSync(join(root,name),'utf8');
const sha=value=>createHash('sha256').update(value).digest('hex');
const [mode,...extra]=process.argv.slice(2);
assert.ok(!extra.length&&[undefined,'--manifest','--refresh','--tracked'].includes(mode),'Use --tracked, --manifest or --refresh');
const files=read('tools/files.txt').trimEnd().split('\n');
const expected=new Set(files);
assert.deepEqual(files,[...expected].sort(),'tools/files.txt must be sorted and unique');
assert.equal(files.length,new Set(files.map(f=>f.toLowerCase())).size,'Case collision');
const portable=/^(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+$/iu;
const reserved=/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu;
const secrets=/(?:gh[pousr]_|github_pat_|sk-proj-)[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u;
const personal=/(?:\/(?:Users|home)\/[^/\s]+\/|[A-Z]:\\Users\\[^\\]+\\)/i;
const exampleWork=/^examples\/(?:cache\/)?(?:en|zh)\/work\.json$/u;
const localOutput=/^(?:.*\.local|README\.local\..*|\.env(?:\..*)?|focus-.*\.json|(?:review(?:\.(?:studio|desk))?|request|handoff|state|receipt|work)(?:[ ._(-].*)?\.json|review(?:[ ._(-].*)?\.html)$/iu;
const privatePath=name=>!exampleWork.test(name)&&name.split('/').some(part=>localOutput.test(part));
const repoList=join(root,'tools/repo-only.txt');
let extras=[];
if(mode==='--tracked'||existsSync(repoList)){
  assert.ok(lstatSync(repoList).isFile()&&realpathSync(repoList)===repoList,'Indirect repository list');
  extras=read('tools/repo-only.txt').trimEnd().split('\n');
  assert.ok(!extras.some(privatePath),'Private local input in repository inventory');
}
const links=[];
let manifest='';
for(const name of files){
  const parts=name.split('/');
  assert.ok(portable.test(name)&&!parts.some(p=>p==='.'||p.endsWith('.')||reserved.test(p))&&name!=='SHA256SUMS','Unsafe member '+name);
  assert.ok(!privatePath(name),'Private local input in release inventory');
  const path=join(root,name);
  assert.ok(lstatSync(path).isFile()&&realpathSync(path)===path,'Not a direct regular file: '+name);
  const raw=readFileSync(path);
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
  assert.ok(!text.includes('\0')&&!text.includes('\r')&&!text.startsWith('\ufeff'),'Require UTF-8 without BOM, LF only: '+name);
  assert.ok(!personal.test(text)&&!secrets.test(text),'Possible private path or credential: '+name);
  if(name.endsWith('.md')){
    for(const m of text.matchAll(/\]\(([^)\n]+)\)/gu)){
      const to=m[1].split('#')[0];
      if(!to||/^https:\/\//u.test(to))continue;
      const target=resolve(dirname(path),decodeURIComponent(to));
      const key=relative(root,target).split(sep).join('/');
      assert.ok(expected.has(key),'Link outside the source package: '+name+' -> '+to);
      links.push([name,key]);
    }
  }
  manifest+=sha(raw)+'  '+name+'\n';
}

const pkg=JSON.parse(read('package.json'));
assert.equal(pkg.name,'dag-anything');
assert.match(pkg.version,/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u);
assert.equal(pkg.private,true);
assert.equal(pkg.license,'MIT');
assert.equal(pkg.author,'paimmme');
const project='https://github.com/paimmme/dag-anything';
assert.deepEqual(pkg.repository,{type:'git',url:'git+'+project+'.git'});
assert.equal(pkg.homepage,project+'#readme');
assert.equal(pkg.bugs.url,project+'/issues');
assert.deepEqual(pkg.bin,{'dag-anything':'cli.mjs'});
assert.deepEqual(pkg.exports,{'.':'./src/index.mjs','./files':'./src/files.mjs'});
assert.deepEqual(pkg.files,[...new Set(pkg.files)].sort());
assert.ok(!pkg.files.some(privatePath),'Private local input in npm inventory');
assert.equal(pkg.engines.node,'>=22');
for(const guide of ['README.md','README.zh-CN.md','docs/DEVELOPMENT.md']){
  if(guide.startsWith('README')){
    const download=project+'/releases/download/v'+pkg.version+'/';
    for(const asset of ['index.html',pkg.name+'-'+pkg.version+'-source.zip',pkg.name+'-'+pkg.version+'.tgz','SHA256SUMS']){
      assert.ok(read(guide).includes(']('+download+asset+')'),'Check '+guide+' download for '+asset);
    }
  }
  const tarballs=read(guide).match(/dag-anything-[0-9][a-z0-9.-]*\.tgz/giu)??[];
  assert.ok(tarballs.length&&tarballs.every(t=>t===pkg.name+'-'+pkg.version+'.tgz'),'Update installation examples in '+guide);
}
assert.ok(read('docs/RELEASE.md').startsWith('# '+pkg.version+' '),'Release note and package versions differ');
for(const [source,target] of links) if(pkg.files.includes(source)){
  assert.ok(target==='package.json'||pkg.files.includes(target),'Broken CLI package link: '+source+' -> '+target);
}
for(const field of ['dependencies','devDependencies','peerDependencies','optionalDependencies','bundledDependencies','bundleDependencies','publishConfig','workspaces']){
  assert.ok(!pkg[field],'Review packaging policy before adding '+field);
}
assert.deepEqual(Object.keys(pkg.scripts).sort(),['browser','build','check','test'],'Lifecycle hooks are not allowed');
for(const name of pkg.files){
  assert.ok(expected.has(name)&&/^(?:src\/|runtime\/|ui\/|examples\/(?:cache\/)?(?:zh|en)\/|docs\/|(?:cli|build)\.mjs$|index\.html$|(?:LICENSE|NOTICE|SECURITY|README(?:\.zh-CN)?)\.md$)/u.test(name),'Unexpected CLI payload: '+name);
}
for(const name of ['LICENSE.md','NOTICE.md','SECURITY.md','README.md','cli.mjs','build.mjs','index.html'])assert.ok(pkg.files.includes(name),name);
assert.equal(read('cli.mjs').split('\n')[0],'#!/usr/bin/env node');
const license=read('LICENSE.md');
assert.equal(sha(license),'1f97f82175b240a91ec29472bdeda6ff5f9b6e4d86b947f9d8eadb7c57f785bd','Review the MIT notice and attribution');
for(const lang of ['en','zh']){
  const cache='examples/cache/'+lang+'/work.json';
  assert.ok(read(cache)===JSON.stringify(await cacheExample(lang),null,2)+'\n','Stale '+cache+'; run node examples/cache/generate.mjs');
  assert.ok(read('docs/figures/cache-'+lang+'.svg')===figure(lang),'Stale diagram: '+lang+'; run node tools/figure.mjs');
  const path='examples/'+lang+'/work.json';
  assert.ok(read(path)===JSON.stringify(await example(lang),null,2)+'\n','Stale '+path+'; run node examples/generate.mjs');
}
const built=await render();
assert.ok(built.includes('<template id="project-license">'+license+'</template>'),'Missing standalone license');
assert.ok(built===read('index.html'),'Stale index.html; run node build.mjs and review the diff');
assert.ok(!/@font-face|data:font|<(?:link|script|img)\b[^>]*(?:src|href)\s*=\s*["']https?:/iu.test(built),'Unexpected external asset or embedded font');
assert.match(built,/connect-src 'none'/u);
const inline=built.split('<script>').at(-1).split('</script>')[0];
assert.ok(built.includes("script-src 'sha256-"+createHash('sha256').update(inline).digest('base64')+"'"));

const sums=join(root,'SHA256SUMS');
if(mode==='--refresh'||mode==='--manifest'){
  const target=mode==='--manifest'?sums:sums+'.next';
  writeFileSync(target,manifest,{flag:'wx'});
  if(target!==sums)renameSync(target,sums);
}else{
  assert.ok(existsSync(sums)&&lstatSync(sums).isFile(),'Missing or linked SHA256SUMS');
  const current=read('SHA256SUMS');
  if(current!==manifest){
    const lines=new Set(current.split('\n'));
    const changed=manifest.trimEnd().split('\n').filter(line=>!lines.has(line)).map(line=>line.slice(66));
    throw Error('Digest mismatch: '+(changed.join(', ')||'extra or reordered entries')+'. Inspect the diff before --refresh.');
  }
}
if(mode==='--tracked'){
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
  const list=git(['ls-files','--stage','-z','--','.']).split('\0').filter(Boolean).map(row=>{
    const [meta,name]=row.split('\t');
    assert.equal(meta.split(' ')[0],name==='cli.mjs'?'100755':'100644','Review file mode for '+name);
    return name;
  });
  assert.deepEqual(extras,[...new Set(extras)].sort());
  assert.ok(extras.every(k=>!expected.has(k)&&k!=='SHA256SUMS'),'Overlapping inventories');
  assert.deepEqual(list.sort(),[...files,...extras,'SHA256SUMS'].sort(),'Git index and repository inventories differ');
  for(const scope of [['--cached','HEAD'],[]]){
    const changed=git(['diff',...scope,'--name-only','-z','--','.']).split('\0').filter(Boolean);
    assert.deepEqual(changed,[],'Tracked contents or file modes changed. Inspect staged and unstaged differences.');
  }
}
console.log(JSON.stringify({sourceFiles:files.length,version:pkg.version,manifest:sha(manifest),tracked:mode==='--tracked'}));
