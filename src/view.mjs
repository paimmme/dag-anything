import * as verdict from '../runtime/ui/verdict.mjs';
import {limits} from '../runtime/engine/src/shared.mjs';
import {boundary,modelOf,versionOf,requireValue,ticketOf} from './session.mjs';

function clipped(text,limit) {
  const glyphs=Array.from(text);
  return glyphs.length>limit?glyphs.slice(0,limit).join('')+'…':text;
}
function brief(status) {
  return {direction:status.direction,coverage:status.coverage,counterCoverage:status.counterCoverage,
    usableCounters:status.usableCounters.slice(0,12),counterCount:status.usableCounters.length};
}
function signals(ctx,id) {
  const s=verdict.stateOf(ctx.model,ctx.sim,id);
  return {
    effective:{...brief(s),review:s.review,affected:s.affected,lost:s.lost,disabled:s.disabled,awaitingSourceCheck:s.awaitingSourceCheck,
      activePremises:s.activePremises.slice(0,18),premisesTruncated:s.premisesTruncated||s.activePremises.length>18},
    original:brief(s.original)
  };
}
function label(ctx,id) {
  const s=ctx.model.engineStatus.get(id);
  return {id,kind:s.kind,state:s.state,text:ctx.sim.direct.has(id)||s.state==='stale'?null:clipped(s.text,200)};
}
function sourceList(ctx) {
  return ctx.frame.doc.sources.map(({id,role,title,sha256})=>({id,role,title:clipped(title,128),sha256,
    disabled:ctx.sim.withdraw.sources.includes(id)}));
}
function reasons(ctx,id) {
  const n=ctx.model.engineStatus.get(id);
  if (ctx.readOnly) return ctx.readOnly;
  if (n.depth>=limits.depth||n.state==='limit') return 'limit';
  if (!['gap','claim'].includes(n.kind)) return 'typed_node';
  if (ctx.frame.queue.includes(id)) return null;
  if (['cycle','expanded','gap'].includes(n.state)) return null;
  return 'not_actionable';
}
function sideOf(ctx,id) {
  const all=ctx.sim.incidents.get(id)??[];
  const counts={total:all.length,active:0,inactive:0,counters:0,activeCounters:0,inactiveCounters:0};
  const side=[];
  for (const l of all) {
    const isCounter=l.rel==='contradicts'&&l.to===id;
    const active=ctx.sim.states.get(l.from)!=='open'&&!ctx.sim.direct.has(l.to);
    counts[active?'active':'inactive']++;
    if (isCounter) {
      counts.counters++;
      counts[active?'activeCounters':'inactiveCounters']++;
    }
    if (side.length<6&&l.to===id) side.push({from:l.from,to:l.to,rel:l.rel,active,
      note:active?clipped(l.note??'',180):null});
  }
  return {sideSummary:counts,side};
}
function expression(e) {
  if (e.cut) return e;
  if (e.ref||e.blocked) {
    const {why,...fields}=e;
    return fields;
  }
  const op=e.all?'all':'any';
  return {[op]:e[op].map(expression),coverage:e.coverage};
}
function nodeView(n,withTree=true) {
  const off=n.disabled||n.awaitingSourceCheck;
  const anchors=n.anchors.slice(0,3).map(a=>({source:a.source,start:a.start,end:a.end,
    quote:off||a.disabled?null:clipped(a.quote,200),disabled:Boolean(off||a.disabled)}));
  return {id:n.id,kind:n.kind,text:off?null:clipped(n.text,220),anchors,
    ...(n.needs&&withTree?{needs:expression(n.needs)}:{}),
    effective:brief(n),original:brief(n.original),disabled:n.disabled,review:n.review,
    awaitingSourceCheck:n.awaitingSourceCheck};
}
export function summaryOf(ctx) {
  const targetDirections={},allDirections={};
  for (const id of ctx.frame.doc.targets) {
    const d=ctx.sim.rows.get(id).direction;
    targetDirections[d]=(targetDirections[d]??0)+1;
  }
  for (const {direction:d} of ctx.sim.rows.values()) allDirections[d]=(allDirections[d]??0)+1;
  return {...versionOf(ctx),...boundary,targets:ctx.frame.doc.targets.length,nodes:ctx.frame.doc.nodes.length,
    targetDirections,allDirections,pending:ctx.frame.queue.length,limited:ctx.frame.limited.length,
    cycles:ctx.frame.graph.cycles.length,warnings:ctx.frame.warnings.length,unverifiedClaims:ctx.frame.doc.targets.length,cautionCount:ctx.model.alerts.size,simulatedWithdrawal:ctx.sim.withdraw};
}
export async function list(state,{offset=0,limit=8,all=false,without=[]}={}) {
  requireValue(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=40,
    'page','offset 取非负整数，limit 取 1 至 40。');
  const ctx=await modelOf(state,{without});
  const ids=all?[...ctx.model.table.keys()]:ctx.frame.doc.targets;
  const items=ids.slice(offset,offset+limit).map(id=>({...label(ctx,id),...signals(ctx,id),sideSummary:sideOf(ctx,id).sideSummary}));
  return {version:'dag-list/3',...summaryOf(ctx),items,sources:sourceList(ctx),
    offset,total:ids.length,next:offset+limit<ids.length?offset+limit:null};
}
export async function focus(state,id,{depth=1,without=[]}={}) {
  requireValue(Number.isInteger(depth)&&depth>=0&&depth<=4,'depth','depth 取 0 至 4。','/depth');
  const ctx=await modelOf(state,{without});
  requireValue(ctx.model.table.has(id),'unknown_target','找不到结点 '+id,'/target');
  const excerpt=verdict.excerpt(ctx.model,ctx.sim,id,{depth,nodes:12,edges:18});
  const stops=reasons(ctx,id);
  const counters=excerpt.counters.slice(0,6);
  const direct=sideOf(ctx,id);
  const clippedNode=n=>Array.from(n.text).length>220||n.anchors.length>3||
    n.anchors.some(a=>Array.from(a.quote).length>200)||n.usableCounters.length>12;
  const selected=ctx.frame.doc.nodes.find(n=>n.id===id);
  const only=/(?:\b(?:only|after|before|unless|except|never|always|not)\b|只有|仅限|才会|之前|之后|从不|始终|除非)/iu;
  const evidence=[...excerpt.nodes,...counters].filter(n=>!n.disabled&&n.id!==id);
  const qualifiers=only.test(selected.text)||evidence.some(n=>n.anchors.some(a=>!a.disabled&&only.test(a.quote)));
  const next=excerpt.nodes.filter(n=>ctx.frame.queue.includes(n.id)).map(n=>n.id);
  const caution=ctx.model.alerts.get(id);
  return {version:'dag-focus/3',...versionOf(ctx),...boundary,target:label(ctx,id),
    ticket:stops?null:ticketOf(ctx,id),stop:stops,canRequest:!stops&&ctx.frame.queue.includes(id)&&ctx.model.engineStatus.get(id).state!=='stale',
    ...signals(ctx,id),...direct,simulatedWithdrawal:ctx.sim.withdraw,
    cautions:[...(caution?[caution]:[]),...(qualifiers?['核对原句与引文中的时序、否定和限定词。']:[])],
    nodes:excerpt.nodes.map(n=>nodeView(n)),edges:excerpt.edges.map(({from,to,path,rel})=>({from,to,path,rel})),
    counters:counters.map(n=>nodeView(n,false)),next,frontier:excerpt.frontier,excluded:excerpt.excluded,
    truncated:excerpt.truncated||ctx.sim.incidents.get(id)?.some(l=>Array.from(l.note??'').length>180)||excerpt.counters.length>6||direct.sideSummary.total>6||
      excerpt.nodes.some(clippedNode)||counters.some(clippedNode)||Array.from(selected.text).length>200};
}

export async function handoff(state,id,{without=[],branch=id}={}) {
  const {model,sim,index,layer}=await modelOf(state,{without});
  const row=model.rows.findIndex(line=>line.ids.includes(id));
  requireValue(row>=0,'unbound_target','需要绑定到待审原文的结点，其他结点可用 show。');
  return verdict.handoff(model,sim,{id,row,branchId:branch,note:layer?.notes.find(n=>n.row===row),revision:index+1});
}
