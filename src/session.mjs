import * as api from '../runtime/engine/src/index.mjs';
import {hash} from '../runtime/engine/src/shared.mjs';
import * as flow from '../runtime/ui/flow.mjs';
import * as studio from '../runtime/ui/studioCore.mjs';
import * as verdict from '../runtime/ui/verdict.mjs';

export const boundary=Object.freeze({semanticReview:'not_assessed',truth:'not_checked'});

export function requireValue(value,code,detail,path='/',exit=2) {
  if (value) return;
  const error=new Error(detail);
  Object.assign(error,{code,path,exit});
  throw error;
}

export function parseNative(raw) {
  requireValue(typeof raw==='string'&&!/^\s*\x60{3}/u.test(raw),'invalid_json','工作文件需要纯 JSON 对象。');
  const data=flow.parse(raw);
  requireValue(['dag-work/2','dag-studio/2'].includes(data.version),'state_format','需要 R2 工作文件或完整工作区，不能从投影反推事件。','/version');
  return data;
}

export function create(answer,sources=[]) {
  return api.start(answer,sources);
}

function withdrawal(model,layer,without) {
  const sources=new Set(layer?.withdraw.sources),nodes=new Set(layer?.withdraw.nodes);
  const keys=new Set(model.doc.sources.filter(s=>s.role==='source').map(s=>s.id));
  for (const value of without) {
    const source=keys.has(value),node=model.table.has(value);
    requireValue(source||node,'unknown_withdrawal','找不到试撤对象 '+value,'/without');
    requireValue(!(source&&node),'ambiguous_withdrawal','来源和结点编号相同，请在工作台分别选择。','/without');
    (source?sources:nodes).add(value);
  }
  return {nodes:[...nodes],sources:[...sources]};
}
export async function modelOf(state,{without=[]}={}) {
  requireValue(['dag-work/2','dag-studio/2'].includes(state?.version),'state_format','需要原生工作文件或工作区。','/version');
  requireValue(Array.isArray(without)&&without.every(id=>typeof id==='string')&&new Set(without).size===without.length,
    'withdrawal','请逐一指定试撤编号，不可重复。','/without');
  state=structuredClone(state);
  const studioFile=state.version==='dag-studio/2';
  const restored=studioFile?await studio.recover(state):null;
  const book=studioFile?state.book:state;
  const frame=restored?.state??await api.inspect(book);
  const index=frame.number;
  const model=await studio.enrich(restored?.current??await flow.checked(frame.doc),frame);
  const layer=studioFile?state.layers[index]:null;
  const withdraw=withdrawal(model,layer,without);
  const sim=verdict.analyze(model,withdraw);
  const digest=await hash(state);
  const readOnly=index!==book.events.length?'historical':
    studioFile&&state.screen!=='read'?'unfinished':
    withdraw.nodes.length+withdraw.sources.length?'simulated':
    book.events.length>=api.limits.versions-1?'version_limit':null;
  return {state,book,index,frame,model,sim,layer,digest,readOnly};
}

export function versionOf(ctx) {
  return {format:ctx.state.version,head:ctx.frame.head,index:ctx.index,events:ctx.book.events.length,
    stateId:ctx.digest,readOnly:ctx.readOnly};
}

export function ticketOf(ctx,id) {
  return id+'@'+ctx.digest;
}
export function guardTicket(ctx,ticket) {
  requireValue(!ctx.readOnly,'read_only','当前视图不可写，原因 '+ctx.readOnly,'/state',3);
  requireValue(typeof ticket==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}@[a-f0-9]{64}$/.test(ticket),
    'invalid_ticket','需要 show 输出的完整选择票据。','/ticket');
  const [id]=ticket.split('@');
  requireValue(ticket===ticketOf(ctx,id),'stale_ticket','状态或阅读层已经改变，请重新查看目标。','/ticket',3);
  requireValue(ctx.model.table.has(id),'unknown_target','未找到目标 '+id,'/ticket');
  return id;
}

export async function packNext(ctx,book,change) {
  let state=book;
  if (ctx.state.version==='dag-studio/2') {
    const layers=structuredClone(ctx.state.layers);
    const current=layers[ctx.index];
    while (layers.length<=book.events.length) layers.push({notes:structuredClone(current.notes),withdraw:{nodes:[],sources:[]}});
    const {session, state:frame}=await studio.materialize(book,book.events.length,layers);
    requireValue(book.seed.bundleId===ctx.book.seed.bundleId,'seed','来源包标识变化。');
    const raw=frame.doc.sources.map(({id,role,text,title})=>({id,role,text,title}));
    const draft=flow.fromBundle({sources:raw},session.versions.map(v=>v.doc));
    const currentModel=await flow.checked(frame.doc);
    const row=currentModel.rows.findIndex(r=>r.ids.includes(change.id));
    const position={row:row<0?ctx.state.position.row:row,path:[change.id],detached:row<0,plain:false,tab:'why',pin:-1,top:0,side:0};
    state=studio.capture({screen:'read',draft,revision:false,position,session},book,null);
  }
  const result=await modelOf(state);
  return {state,change:{...change,from:ctx.index,to:result.index,
    eventTypes:book.events.slice(ctx.index).map(e=>e.type),parentHead:ctx.frame.head,head:book.head}};
}
