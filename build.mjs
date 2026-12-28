import {existsSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
import {fileURLToPath} from 'node:url';
import * as lens from './src/lens.mjs';

const read=f=>readFileSync(new URL(f,import.meta.url),'utf8').replaceAll('\r\n','\n');
function wrap(name,filename){
  const exports=[];
  const raw=read(filename).replace(/^import \{([^}\n]+)\} from '[^']*\/(\w+)\.mjs';$/gm,'const {$1}=lib.$2;')
    .replace(/^import \* as (\w+) from '.*';/gm,'')
    .replace(/^export ((?:async )?(?:function|class|const) (\w+))/gm,(_,def,key)=>{exports.push(key);return def;});
  if(/^(import|export)\b/m.test(raw))throw Error('Unexpected module: '+filename);
  return 'const '+name+'=lib.'+name+'=(()=>{\n'+raw+'\nreturn {'+exports.join(',')+'};})();';
}
function group(dir,names){return names.split(' ').map(n=>wrap(n,'runtime/'+dir+'/'+n+'.mjs'));}
function script(){
  const value=['(()=>{','"use strict";const lib={};',
    ...group('engine/core','protocol graph query compare'),'const engine={...protocol,...graph,...query,...compare};',
    ...group('engine/src','shared blocks task proposal work'),'const api={...shared,...work,...query};',
    wrap('desk','runtime/ui/review.mjs'),...group('ui','flow search verdict studioCore'),'const studio=studioCore;',
    wrap('session','src/session.mjs'),wrap('bridge','src/view.mjs'),wrap('editing','src/edit.mjs'),wrap('lens','src/lens.mjs'),
    wrap('replay','ui/replay.mjs'),
    'const seed=JSON.parse(document.getElementById("payload").textContent);',
    ...['icons','reader','example','panels','tasks','events'].map(s=>read('ui/'+s+'.js')),'})();'].join('\n');
  new Script(value);
  if(/<\/script/i.test(value))throw Error('Unsafe script content');
  return value;
}
export async function render(payload=null){
  const examples=dir=>['zh','en'].map(lang=>JSON.parse(read('examples/'+dir+lang+'/work.json')));
  let input=payload??{samples:examples('cache/'),library:examples(''),id:'q2',lang:'auto'};
  if(input.samples){
    for(const data of [...input.samples,...input.library||[]])await lens.load(data);
  }else{
    const view=await lens.load(input.data,input.at);
    const chosen=lens.activeView(view,input.without,input.sources,input.nodes);
    const snapshot=lens.atRevision(chosen,{preserve:true});
    await lens.load(snapshot);
    input={data:snapshot,lang:input.lang||'zh',id:input.id??null};
  }
  const code=script(),hash=createHash('sha256').update(code).digest('base64');
  const license=read('LICENSE.md').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return read('ui/page.html').replace('@@license@@',()=>license)
    .replace('@@css@@',()=>read('ui/design.css')+'\n'+read('ui/experience.css')).replace('@@sha@@',hash).replace('@@js@@',()=>code)
    .replace('@@json@@',()=>JSON.stringify(input).replaceAll('<','\\u003c'));
}
if(import.meta.main??(!!process.argv[1]&&process.argv[1]!=='-'&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))){
  const page=await render();
  writeFileSync(new URL('index.html',import.meta.url),page);
  console.log('index.html',Buffer.byteLength(page),'bytes');
}
