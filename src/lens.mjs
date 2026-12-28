import * as editing from './edit.mjs';
import * as bridge from './view.mjs';
import * as api from '../runtime/engine/src/index.mjs';
import * as engine from '../runtime/engine/core/index.mjs';
import * as desk from '../runtime/ui/review.mjs';
import * as flow from '../runtime/ui/flow.mjs';
import * as studioCore from '../runtime/ui/studioCore.mjs';
import * as verdict from '../runtime/ui/verdict.mjs';
import * as search from '../runtime/ui/search.mjs';

export const empty=()=>({nodes:[],sources:[]});
const freshLayer=()=>({notes:[],withdraw:empty()});
export function requireInput(ok,code,detail){
  if(!ok)throw Object.assign(new Error(detail),{code});
}
export function unique(list){return [...new Set(list)];}
export function parse(raw){
  requireInput(typeof raw==='string'&&!/^\s*\x60{3}/u.test(raw),'invalid_json','Use a JSON file without a Markdown fence.');
  return flow.parse(raw);
}
export const start=api.start;
export const lookup=search.lookup;
export const revise=api.revise;
export function position(view,id){
  const i=view.m.rows.findIndex(r=>r.ids.includes(id));
  return i;
}
export function simulate(view,w){
  const {m}=view;
  for(const s of w.sources)requireInput(m.doc.sources.some(p=>p.role==='source'&&p.id===s),'source_id','Unknown external source: '+s);
  const withdraw={nodes:unique(w.nodes),sources:unique(w.sources)};
  const sim=verdict.analyze(m,withdraw);
  return {...view,withdraw,sim};
}
export async function load(data,at){
  let book=null,state,doc,index=0,layers=[],position=null,legacy=null;
  if(data.version==='dag-work/2'||data.version==='dag-studio/2'){
    if(data.version==='dag-studio/2'){
      await studioCore.recover(data);
      book=data.book;layers=structuredClone(data.layers);
      index=at??data.index;
      if(index===data.index)position=data.position;
    }else{
      book=data;index=at??book.events.length;
      layers=Array.from({length:book.events.length+1},freshLayer);
    }
    state=await api.inspect(book,index);doc=state.doc;
  }else if(data.version==='dag-anything/1'){
    legacy=desk.archive([desk.entry(data)],0);doc=data;
  }else if(data.version==='dag-desk/1'||data.version==='dag-reader/2'){
    const restored=data.version==='dag-desk/1'?await desk.restore(data):(await flow.restore(data)).archive;
    requireInput(restored,'missing_session','Open the saved graph, not an unfinished draft.');
    index=at??restored.index;
    if(index===restored.index)position=data.position;
    requireInput(Number.isSafeInteger(index)&&restored.versions[index],'revision','Invalid revision');
    legacy=desk.archive(restored.versions,index);doc=legacy.versions[index].doc;
  }else throw Object.assign(Error('Expected dag-work/2, dag-studio/2, dag-anything/1 or dag-desk/1.'),{code:'format'});
  if(legacy){
    requireInput(at===undefined||at===index,'revision','Invalid document index');
    layers=legacy.versions.map(({notes,withdraw})=>({notes,withdraw}));
  }
  const m=await studioCore.enrich(await flow.checked(doc),state);
  const view={book,index,position,m,layers,legacy,pristine:data};
  return simulate(view,layers[index].withdraw);
}
function unusable(view,k){
  const s=view.sim.rows.get(k);
  if(s.disabled)return 'withdrawn';
  if(s.awaitingSourceCheck)return 'stale';
  if(s.coverage==='open')return s.affected?'withdrawn':'missing';
  if(s.coverage==='conditional')return 'conditional';
  return 'available';
}
export function signal(view,id){
  const {m,sim}=view;
  const s=sim.rows.get(id);
  requireInput(s,'unknown_node','Unknown node: '+id);
  const counts={active:0,withdrawn:0,stale:0,missing:0,conditional:0};
  for(const k of s.counterRefs){
    const key=s.disabled?'withdrawn':s.usableCounters.includes(k)?(sim.states.get(k)==='conditional'?'conditional':'available'):unusable(view,k);
    if(key==='available'||key==='conditional')counts.active++;
    if(key!=='available')counts[key]++;
  }
  const n=m.table.get(id);
  const remains=s.coverage!=='open';
  const independent=n.anchors?.length&&!n.needs&&n.anchors.every(a=>m.doc.sources.find(s=>s.id===a.source)?.role==='generated');
  const conditional=s.coverage==='conditional';
  let label;
  if(s.disabled)label='off';
  else if(s.awaitingSourceCheck)label='stale';
  else if(counts.active)label=remains?'conflict':counts.conditional===counts.active?'conditionalCounter':'counter';
  else if(s.direction==='H')label='assumption';
  else if(!remains)label=s.direction==='P'?'pending':'gap';
  else if(conditional)label='conditional';
  else if(n.review||independent||m.alerts?.has(id))label='review';
  else if(s.affected)label='alternate';
  else if(s.review)label='review';
  else label=m.doc.targets.includes(id)?'path':'located';
  return {label,counts,semanticReview:'not_assessed',truth:'not_checked',review:s.review,sourceCheck:s.awaitingSourceCheck,
    direction:s.direction,positive:s.coverage,counter:s.counterCoverage,affected:s.affected,
    selected:id,original:s.original,reviewHint:m.alerts?.get(id)||null};
}
export function audit(view){
  const {m,index,sim,withdraw}=view;
  return {version:'dag-audit/2',semanticReview:'not_assessed',truth:'not_checked',index,head:m.head,simulatedWithdrawal:withdraw,structural:{...m.summary,scope:'underlying_links_only'},unverifiedClaims:m.doc.targets.length,
    targets:m.doc.targets.map(k=>verdict.stateOf(m,sim,k)),warnings:m.warnings||[],cautions:studioCore.conflicts(m)};
}
export function handoff(view,id,branch=id){
  const row=position(view,id);
  requireInput(row>=0,'unbound','Use an item bound to the answer.');
  return verdict.handoff(view.m,view.sim,{id,row,branchId:branch,note:view.layers[view.index].notes.find(n=>n.row===row),revision:view.index+1});
}
export const ticketText=verdict.printHandoff;
export function focusSpec(view,id){
  const {pristine,index,withdraw,book}=view;
  const studioInput=pristine.version==='dag-studio/2';
  const initial=studioInput?pristine.layers[index].withdraw:empty();
  const without=['nodes','sources'].flatMap(key=>withdraw[key].filter(k=>!initial[key].includes(k)));
  const sameBase=(studioInput?pristine.index:book.events.length)===index&&
    ['nodes','sources'].every(key=>initial[key].every(k=>withdraw[key].includes(k)))&&
    !without.some(k=>view.m.table.has(k)&&view.m.doc.sources.some(s=>s.id===k));
  const state=sameBase?pristine:save(view,id);
  return {state,without:sameBase?without:[]};
}
export async function focus(view,id,depth=1){
  if(!view.book)return legacyFocus(view,id,depth);
  const {state,without}=focusSpec(view,id);
  return bridge.focus(state,id,{depth,without});
}
function legacyFocus(view,id,depth){
  requireInput(Number.isSafeInteger(depth)&&depth>=0&&depth<=4,'depth','Depth must be 0–4');
  const {m,sim,withdraw,index}=view;
  const current=signal(view,id);
  const ex=engine.expand(m.graph,id,{depth,nodes:12,edges:18});
  const side=sim.incidents.get(id)||[];
  const describe=n=>{
    const s=sim.rows.get(n.id);
    const hidden=s.disabled||s.awaitingSourceCheck;
    const chars=hidden?[]:Array.from(n.text);
    return {id:n.id,kind:n.kind,text:chars.slice(0,240).join(''),clipped:chars.length>240,
      effective:s.coverage,review:s.review,withdrawn:s.disabled,stale:s.awaitingSourceCheck,
      locations:n.anchors.slice(0,3).map(({source,start,end})=>({source,start,end}))};
  };
  const nodes=ex.nodes.map(n=>({...describe(n),...(n.needs?{needs:n.needs}:{})}));
  const others=side.slice(0,6).map(e=>({from:e.from,to:e.to,relation:e.rel,other:describe(m.table.get(e.from===id?e.to:e.from))}));
  const sideSummary={};
  for(const link of side){
    const state=unusable(view,link.from===id?link.to:link.from);
    const row=sideSummary[link.rel]??={active:0,withdrawn:0,unresolved:0};
    row[current.label==='off'||state==='withdrawn'?'withdrawn':state==='available'||state==='conditional'?'active':'unresolved']++;
  }
  const truncated=ex.truncated||side.length>6||[...nodes,...others.map(l=>l.other)].some(n=>n.clipped||m.table.get(n.id).anchors.length>3);
  return {version:'dag-reader-focus/1',semanticReview:'not_assessed',truth:'not_checked',ticket:null,head:m.head??null,index,bundleId:m.bundle.bundleId,id,checked:'structure-only',
    simulatedWithdrawal:withdraw,current,nodes,side:others,sideSummary,truncated};
}
export function save(view,id){
  const {book,index,m,withdraw}=view;
  const layers=structuredClone(view.layers);layers[index].withdraw=structuredClone(withdraw);
  if(!book){
    const copy=structuredClone(view.legacy);copy.index=index;copy.versions[index].withdraw=structuredClone(withdraw);
    return copy;
  }
  if(view.pristine.version==='dag-studio/2'&&view.pristine.screen!=='read'&&index===view.pristine.index)return {...structuredClone(view.pristine),layers};
  const row=Math.max(position(view,id),0);
  return {version:'dag-studio/2',book,index,layers,job:null,screen:'read',revision:false,
    position:{row,path:[id],detached:!m.rows[row].ids.includes(id),tab:'why',pin:-1,plain:false,top:0,side:0},
    draft:flow.fromBundle(m.bundle,[m.doc])};
}
export async function applyChange(view,book){
  requireInput(view.book&&book.events.length>view.book.events.length,'version','Update needs a new event.');
  const next=await load(book);
  next.layers.splice(0,view.layers.length,...structuredClone(view.layers));next.layers[view.index].withdraw=view.withdraw;
  for(let i=view.layers.length;i<next.layers.length;i++)next.layers[i].notes=structuredClone(view.layers[view.index].notes);
  return next;
}
export function editable(view){
  return !!view.book&&!(view.pristine.version==='dag-studio/2'&&view.pristine.screen!=='read')&&view.index===view.book.events.length&&view.book.events.length<api.limits.versions-1&&!view.withdraw.nodes.length&&!view.withdraw.sources.length;
}
export function actionable(view,id){
  const n=view.m.engineStatus?.get(id);
  return editable(view)&&n?.depth<api.limits.depth&&['gap','claim'].includes(n?.kind)&&n.state!=='limit';
}
export async function note(view,id,mode,anchor,reason,join){
  requireInput(editable(view),'read_only','Use latest version with no simulated withdrawal.');
  requireInput(actionable(view,id),'typed_node','Choose a claim or a gap.');
  if(mode==='unknown'){
    const {state}=focusSpec(view,id);
    const selection=await bridge.focus(state,id);
    const update=await editing.unknown(state,selection.ticket,reason);
    return applyChange(view,update.state.book||update.state);
  }
  const relation=({support:'supports',counter:'contradicts',qualify:'qualifies'})[mode];
  requireInput(relation&&anchor,'relation','Select a relation and a source.');
  const {state}=focusSpec(view,id);
  const selection=await bridge.focus(state,id);
  requireInput(selection.ticket,'read_only','This selection cannot be edited.');
  const edit={ref:anchor.source,quote:anchor.quote,start:anchor.start,reason,relation,by:'manual'};
  if(join)edit.join=join;
  const update=await editing.extend(state,selection.ticket,edit);
  const next=await applyChange(view,update.state.book||update.state);
  if(state.version==='dag-studio/2')next.pristine=update.state;
  return next;
}

export function atRevision(view,{preserve=false}={}){
  if(preserve&&view.book&&view.index===view.book.events.length&&view.pristine.version==='dag-work/2'&&
     !view.withdraw.sources.length&&!view.withdraw.nodes.length)return view.pristine;
  if(preserve&&view.pristine.version==='dag-studio/2'&&view.pristine.screen==='read'&&view.index===view.book.events.length&&
      view.pristine.index===view.index&&JSON.stringify(view.pristine.layers[view.index].withdraw)===JSON.stringify(view.withdraw))return view.pristine;
  if(!view.book)return {version:'dag-desk/1',index:view.index,versions:view.legacy.versions.slice(0,view.index+1).map((v,i)=>({...v,withdraw:view.layers[i].withdraw}))};
  const {book,index,m}=view;
  const selected=view.position?.path?.[0];
  const key=m.doc.targets.includes(selected)?selected:m.doc.targets[0];
  const data=save({...view,pristine:book},key);
  data.book={...book,head:m.head,events:book.events.slice(0,index)};
  data.layers=data.layers.slice(0,index+1);
  if(view.position&&view.position.path?.[0]===key)data.position=structuredClone(view.position);
  return data;
}
export function activeView(view,without=[],sources=[],nodes=[]){
  const w=structuredClone(view.withdraw);
  for(const k of without){
    const isSource=view.m.doc.sources.some(s=>s.role==='source'&&s.id===k);
    const isNode=view.m.table.has(k);
    requireInput(isSource!==isNode,'without','Unknown or ambiguous withdrawal.');
    w[isSource?'sources':'nodes'].push(k);
  }
  w.sources.push(...sources);w.nodes.push(...nodes);
  return simulate(view,w);
}
export async function stale(view){
  if(!view.book)return [];
  const {session,state}=await studioCore.materialize(view.book,view.index);
  return studioCore.staleQuotes(session,state);
}
