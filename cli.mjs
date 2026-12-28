#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {readFileSync} from 'node:fs';
import {lstat,realpath} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {checkLocal,inDirectory} from './src/paths.mjs';
import * as agent from './src/index.mjs';
import * as lens from './src/lens.mjs';
import {requireValue as need,guardTicket} from './src/session.mjs';
import {asJSON,maxState,readText,rawMaterial,saveNew,writeCase,openCase,verify} from './src/files.mjs';
import {limits} from './runtime/engine/src/shared.mjs';
import {render} from './build.mjs';

const commands={
  new:['ANSWER OUT_DIR',2,'source*'],
  init:['ANSWER [SOURCE ...]',[1,40],'out'],
  import:['STATE_JSON OUT_DIR',2],
  verify:['CASE',1,'parent'],
  check:['CASE',1,'strict?','at','out'],
  blocks:['CASE',1,'ref','offset','limit','out'],
  list:['CASE',1,'offset','limit','all?','without*','at','out'],
  show:['CASE ID',2,'depth','without*','at','save','out'],
  state:['CASE',1,'at','without*','drop-source*','drop-node*','out'],
  report:['CASE',1,'at','expect-head','without*','drop-source*','drop-node*','lang','out'],
  export:['CASE',1,'at','expect-head','out'],
  find:['CASE QUOTE',2,'limit','ref','out'],
  candidates:['CASE',1,'out'],
  add:['CASE SELECT OUT_DIR',3,'ref','file','relation','quote','start','join','reason','by'],
  unknown:['CASE SELECT OUT_DIR',3,'reason'],
  reopen:['CASE SELECT OUT_DIR',3,'reason','retire-counters?'],
  change:['CASE SOURCE FILE [OUT_DIR]',[3,4],'expect','out'],
  ask:['CASE ID',2,'include*','lang','expect','save','out'],
  apply:['CASE REQUEST_JSON REPLY_JSON [OUT_DIR]',[3,4],'out'],
  handoff:['CASE ID',2,'branch','without*','drop-source*','drop-node*','at','out'],
  ticket:['CASE ID',2,'branch','without*','drop-source*','drop-node*','at','out']
};
function parse(cmd,args){
  if(cmd==='ask'&&args.some(arg=>arg==='--pin'||arg.startsWith('--pin='))){
    need(false,'pin_is_not_scope','A pin is not permission. Use --include s1.1 for each approved passage.');
  }
  need(Object.hasOwn(commands,cmd),'usage','Run node cli.mjs help.');
  const [hint,count,...names]=commands[cmd];
  const options=Object.fromEntries(names.map(s=>[s.replace(/[?*]$/u,''),{type:s.endsWith('?')?'boolean':'string',multiple:s.endsWith('*')}]));
  const {values:v,positionals:files,tokens}=parseArgs({args,options,allowPositionals:true,tokens:true});
  const seen=new Set();
  for(const token of tokens)if(token.kind==='option'){
    const key=token.name;
    need(options[key].multiple||!seen.has(key),'duplicate_flag','Do not repeat --'+key);
    seen.add(key);
    if(token.value!==undefined)need(token.value.trim(),'empty_flag','Empty --'+key);
  }
  const [lo,hi]=Array.isArray(count)?count:[count,count];
  need(files.length>=lo&&files.length<=hi&&files.every(f=>f.trim()),'usage',cmd+' '+hint);
  need(!(v.out&&v.save)&&!(v.out&&['apply','change'].includes(cmd)&&files.length===4),'duplicate_destination','Provide only one output.');
  for(const k of ['depth','at','limit','offset','start'])if(k in v){
    need(/^(0|[1-9][0-9]*)$/u.test(v[k])&&Number.isSafeInteger(Number(v[k])),'integer','Expected canonical unsigned integer --'+k);
    v[k]=Number(v[k]);
  }
  need(!v.lang||['zh','en'].includes(v.lang),'language','Use zh or en.');
  need(!['apply','change'].includes(cmd)||files.length===4||v.out,'destination','Supply a fresh output directory or --out STATE_JSON.');
  return {files,v};
}
async function selector(value){
  if(value!=='-'&&!value.startsWith('@'))return value;
  const data=asJSON(await readText(value==='-'?'-':value.slice(1),maxState));
  need(data?.version==='dag-focus/3','selection_format','Use a selection file from show.');
  need(data.ticket&&data.stop===null,'read_only','Request a fresh editable selection.','/ticket',3);
  need(data.ticket===data.target?.id+'@'+data.stateId,'stale_ticket','Invalid selection. Run show again.','/ticket',3);
  return data.ticket;
}
async function input(path){
  checkLocal(path);
  if(path!=='-'&&(await lstat(path)).isDirectory())return openCase(path);
  const state=agent.parseNative(await readText(path,maxState));
  return {state,ctx:await agent.modelOf(state)};
}
async function run(cmd,files,v){
  const [path,id,arg,output]=files;
  if(cmd==='init'||cmd==='new'){
    const answer=await rawMaterial(path),sources=[];
    const refs=cmd==='init'?files.slice(1):v.source||[];
    need(refs.length<limits.sources,'length','At most 39 sources.');
    for(const p of refs)sources.push(await rawMaterial(p));
    const state=await agent.create(answer,sources);
    return cmd==='init'?state:writeCase(id,state,{type:'new'});
  }
  if(cmd==='import'){
    const raw=await readText(path,maxState);
    return writeCase(id,agent.parseNative(raw),{type:'import'},{raw});
  }
  if(cmd==='verify')return verify(path,v.parent);
  const parent=await input(path);
  const {state,ctx}=parent;
  if(v.out||v.save){
    const dest=v.out||v.save;
    checkLocal(dest);
    if(parent.dir){
      const folder=await realpath(dirname(resolve(dest)));
      need(!inDirectory(parent.dir,folder),'nested_case','Choose a destination outside the case.');
    }
  }
  if(cmd==='ask')return agent.request(state,id,v.include||[],v.lang||'zh',v.expect?await selector(v.expect):undefined);
  if(cmd==='blocks'){
    need(ctx.frame.doc.sources.some(s=>s.role==='source'&&s.id===v.ref),'source_ref','Choose a source with --ref s1.');
    const items=ctx.model.catalog.entries.filter(e=>e.part.source===v.ref);
    const limit=v.limit??8,offset=v.offset??0;
    need(limit>=1&&limit<=40,'length','Limit must be 1–40.');
    return {...agent.boundary,candidatesOnly:true,head:ctx.frame.head,stateId:ctx.digest,source:v.ref,total:items.length,offset,
      items:items.slice(offset,offset+limit).map(({part})=>({id:part.id,start:part.start,end:part.end,
        text:ctx.sim.withdraw.sources.includes(v.ref)?null:part.text}))};
  }
  if(cmd==='find'){
    const limit=v.limit??8;
    need(limit>=1&&limit<=40&&id.length<=600,'query','Use limit 1–40 and query length 1–600.');
    if(v.ref)need(ctx.frame.doc.sources.some(s=>s.role==='source'&&s.id===v.ref),'source_ref','Unknown source.');
    const found=lens.lookup(ctx.model.catalog,id,{source:v.ref,exact:true,limit});
    return {version:'dag-find/3',...agent.boundary,candidatesOnly:true,head:ctx.frame.head,stateId:ctx.digest,total:found.total,truncated:found.total>limit,items:found.items.map(({part:p})=>{
      const off=ctx.sim.withdraw.sources.includes(p.source),starts=[];
      for(let i=p.text.indexOf(id);!off&&i>=0;i=p.text.indexOf(id,i+1))starts.push(p.start+i);
      return {block:p.id,source:p.source,start:p.start,end:p.end,disabled:off,text:off?null:p.text,exactStarts:starts};
    })};
  }
  if(['apply','change','add','unknown','reopen'].includes(cmd)){
    let result;
    if(cmd==='apply'){
      const task=asJSON(await readText(id));
      result=await agent.submit(state,task,await readText(arg,limits.proposal*4));
    }else if(cmd==='change'){
      if(v.expect)guardTicket(ctx,await selector(v.expect));
      result=await agent.updateSource(state,id,await rawMaterial(arg));
    }else{
      const selection=await selector(id);
      if(cmd==='unknown')result=await agent.unknown(state,selection,v.reason);
      else if(cmd==='reopen')result=await agent.reopen(state,selection,v.reason,!!v['retire-counters']);
      else{
        if(v.file)v.file=await rawMaterial(v.file);
        result=await agent.extend(state,selection,v);
      }
    }
    if(v.out)return result.state;
    return writeCase(output??arg,result.state,result.change,{parent:parent.dir?parent:null});
  }
  const view=lens.activeView(await lens.load(state,v.at),v.without,v['drop-source'],v['drop-node']);
  if(v['expect-head']!==undefined){
    need(/^[a-f0-9]{64}$/.test(v['expect-head']),'invalid_head','Expected the full event head.');
    need(v['expect-head']===view.m.head,'revision_mismatch','The selected revision does not match the handoff. Check its index and head.','/head',3);
  }
  switch(cmd){
    case 'candidates':return {...agent.boundary,candidatesOnly:true,items:await lens.stale(view)};
    case 'show':{
      const result=await lens.focus(view,id,v.depth);
      if(parent.dir&&v.at===undefined&&view.m.doc.targets.includes(id)){
        const params=new URLSearchParams();
        for(const key of v.without||[])params.append('without',key);
        result.url='review.html#'+id+(params.size?'?'+params:'');
      }
      return result;
    }
    case 'list':{
      const {state:base,without}=lens.focusSpec(view,view.m.doc.targets[0]);
      return agent.list(base,{...v,without});
    }
    case 'state':return lens.audit(view);
    case 'check':{
      const result=lens.audit(view);
      const clean=result.structural.ready&&!result.warnings.length&&!result.cautions.length&&
        !view.withdraw.nodes.length&&!view.withdraw.sources.length;
      if(v.strict&&!clean)process.exitCode=1;
      return {version:'dag-check/3',...agent.boundary,structurallyValid:true,clean,
        unverifiedClaims:result.targets.length,index:result.index,head:result.head,
        cautions:result.cautions,warnings:result.warnings,targets:result.targets};
    }
    case 'export':return view.m.doc;
    case 'report':return render({data:lens.atRevision(view,{preserve:true}),lang:v.lang||'zh'});
    case 'handoff':return lens.handoff(view,id,v.branch);
    case 'ticket':return lens.ticketText(lens.handoff(view,id,v.branch));
  }
}
try{
  const [cmd,...args]=process.argv.slice(2);
  if(cmd==='--version'||cmd==='-v'){
    need(!args.length,'usage','Version takes no other arguments.');
    const {name,version}=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8'));
    console.log(JSON.stringify({name,version,node:process.version}));
  }else if(!cmd||cmd==='help'||cmd==='--help'){
    need(!args.length,'usage','Help takes no other arguments.');
    console.log(JSON.stringify({version:'dag-cli/3',...agent.boundary,usage:['--version',...Object.entries(commands).map(([k,[hint,,...opts]])=>k+' '+hint+' '+opts.map(s=>'--'+s).join(' '))],scope:'ask includes only one target and explicitly selected --include source blocks. No implicit pins.'}));
  }else{
    const {files,v}=parse(cmd,args);
    const result=await run(cmd,files,v);
    if(v.out||v.save)await saveNew(v.out||v.save,result);
    if(!v.out)process.stdout.write(typeof result==='string'?result:JSON.stringify(result)+'\n');
  }
}catch(e){
  const code=e.code??'invalid_input';
  const conflict=['EEXIST','stale_task','bad_ticket','not_pending','stopped','versions','depth_limit','not_reopenable'];
  const exit=e.exit??(conflict.includes(code)?3:['EACCES','EIO','EPERM','ENOSPC','EROFS','EMFILE'].includes(code)?5:2);
  const kind=({2:'input_error',3:'conflict',4:'integrity_error',5:'system_error'})[exit];
  const detail=code==='invalid_json'?'Malformed JSON input.':code==='duplicate_key'?'Duplicate JSON key.':e.message;
  console.error(JSON.stringify({version:'dag-error/3',code,error:code,kind,path:e.path??'/',detail,exit,...agent.boundary}));
  process.exitCode=exit;
}
