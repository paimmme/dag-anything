import * as api from '../engine/src/index.mjs';
import * as desk from './review.mjs';
import * as flow from './flow.mjs';
import * as search from './search.mjs';
import * as verdict from './verdict.mjs';

const ensure=flow.required;
function fields(object,names){
  ensure(object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).length===names.length&&names.every(k=>Object.hasOwn(object,k)),'工作区字段不完整或包含未知键。');
}
export function capture(reader,book,job){
  if(!book)return reader;
  const {session,...data}=reader;
  const layers=session.versions.map(({notes,withdraw})=>({notes,withdraw}));
  return {...data,version:'dag-studio/2',book,index:session.index,layers,job:reader.screen==='handoff'?job:null};
}
export async function materialize(book,index=book.events.length,layers=[]){
  const state=await api.timeline(book,index);
  const versions=state.docs.map((doc,i)=>({doc,notes:layers[i]?.notes||[],withdraw:layers[i]?.withdraw||{nodes:[],sources:[]}}));
  return {session:desk.archive(versions,index),state};
}
export async function recover(data){
  fields(data,['version','screen','draft','revision','position','book','index','layers','job']);
  ensure(data.version==='dag-studio/2'&&Number.isSafeInteger(data.index)&&Array.isArray(data.layers)&&data.layers.length===data.book?.events?.length+1,'工作区版本列表不完整。');
  for(const layer of data.layers){
    fields(layer,['notes','withdraw']);
    ensure(Array.isArray(layer.notes)&&layer.withdraw,'缺少批注或撤回列表。');
  }
  const {session,state}=await materialize(data.book,data.index,data.layers);
  const reader={...data,version:'dag-reader/2',session};
  const restored=await flow.restore(reader,true);
  let task=null;
  if(data.screen==='handoff'){
    ensure(data.index===data.book.events.length&&data.job?.base===data.book.head,'待办属于不同版本。');
    task=await api.prepare(data.book,data.job.focus,data.job.pins);
    ensure(task.job.ticket===data.job.ticket&&data.job.version==='dag-task/2','任务校验失败。');
  }else ensure(data.job===null,'任务不属于当前页面。');
  return {...restored,archive:session,state,task};
}
export async function enrich(m,state){
  m.catalog=search.index(m.doc.sources);
  if(state){
    m.queue=state.queue;m.parts=state.parts;m.warnings=state.warnings;
    m.head=state.head;m.engineStatus=new Map(state.statuses.map(s=>[s.id,s]));
  }
  m.alerts=new Map(conflicts(m).map(x=>[x.id,x.message]));
  return m;
}
export function conflicts(model,previous=null){
  const alerts=[];
  const directions=verdict.analyze(model,{nodes:[],sources:[]});
  const prior=previous?verdict.analyze(previous,{nodes:[],sources:[]}):null;
  for(const id of model.graph.targets){
    const node=model.table.get(id),s=directions.rows.get(id);
    if(s.direction==='C')alerts.push({id,message:'同时存在支持与反证，须核对冲突。'});
    if(prior&&['S','R'].includes(prior.rows.get(id)?.direction)&&prior.rows.get(id).direction!==s.direction)
      alerts.push({id,message:'本次改变了原判断方向，核对否定词、论域与版本。'});
    if(s.direction!=='S')continue;
    const evidence=desk.origins(model,id).filter(r=>r.anchor.source!=='a');
    const samples=evidence.map(r=>{
      const {source,start,end}=r.anchor;
      const original=model.doc.sources.find(s=>s.id===source).text;
      return original.slice(Math.max(0,start-80),end+40);
    });
    if(samples.some(q=>/作废|过期|撤销|已撤回|已更正|请勿引用|retracted|superseded/iu.test(q)))
      alerts.push({id,message:'引文附近可能有作废或更正说明，先读上下文。'});
    const t=node.text;
    const before=/\bbefore\b|之前|以前|早于|前才/iu;
    const after=/\bafter\b|之后|以后|晚于|后允许/iu;
    const opposing=(a,b)=>before.test(a)&&!after.test(a)&&after.test(b)&&!before.test(b);
    const quotes=evidence.map(r=>r.anchor.quote);
    const temporal=quotes.some(q=>opposing(t,q)||opposing(q,t));
    const neg=/不显著|没有达到|未通过|不支持|未达|未发现|未能|无证据|未获|并非|\bnot\b/iu;
    const high=/必然|都在|一定|全部|每次|所有|任何|一致|显著|绝对|完全|唯一|总是|普遍|证明|\ball\b|\balways\b/iu;
    if((!neg.test(t)&&quotes.some(q=>neg.test(q)))||high.test(t))
      alerts.push({id,message:'主张含量词、强断言或引文含否定。请逐字核对支持方向。'});
    if(temporal)alerts.push({id,message:'时序可能相反：原句与材料分别使用了前和后（before / after）。方向未核实。'});
  }
  return alerts;
}

export function staleQuotes(session,state){
  const warnings=state.warnings.filter(w=>w.code==='stale');
  if(!warnings.length)return [];
  const prior=session.versions.slice(0,session.index).reverse();
  const history=prior.map(({doc})=>new Map(doc.nodes.map(n=>[n.id,n])));
  const lost=[];
  for(const w of warnings){
    for(const version of history){
      const hits=version.get(w.id)?.anchors?.filter(a=>a.source===w.source);
      if(!hits?.length)continue;
      for(const a of hits)lost.push({id:w.id,old:a});
      break;
    }
  }
  return desk.candidates(lost,state.doc.sources);
}
