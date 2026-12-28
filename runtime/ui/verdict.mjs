import * as engine from '../engine/core/index.mjs';
import * as desk from './review.mjs';

export const directions={H:'假定条件',S:'提案支持',R:'有反证',U:'待补证',C:'正反并存',P:'待拆解',X:'已试撤'};
export const levelName={open:'待补证',conditional:'有条件',anchored:'有定位'};
function grade(expr,values){
  if(expr.blocked)return 'open';
  if(expr.ref)return values.get(expr.ref);
  const children=(expr.all||expr.any).map(e=>grade(e,values));
  const low=expr.all?'open':'anchored';
  return children.includes(low)?low:children.includes('conditional')?'conditional':expr.all?'anchored':'open';
}
function pick(values){
  return values.includes('anchored')?'anchored':values.includes('conditional')?'conditional':'open';
}
export function analyze(model,withdraw){
  const {graph,table}=model;
  const sim=desk.coverage(graph,withdraw);
  const before=new Map(graph.projection.nodes.map(n=>[n.id,n.coverage]));
  const opponents=new Map(),incidents=new Map();
  for(const l of graph.links){
    if(l.rel==='contradicts'){
      if(!opponents.has(l.to))opponents.set(l.to,[]);
      opponents.get(l.to).push(l.from);
    }
    for(const key of [l.from,l.to]){
      if(!incidents.has(key))incidents.set(key,[]);
      incidents.get(key).push(l);
    }
  }
  const staleIds=(model.warnings||[]).filter(w=>w.code==='stale').map(w=>w.id);
  const stale=staleIds.length?engine.impact(graph,{nodes:staleIds}):null;
  const suspended=new Set([...(stale?.affected||[]),...(stale?.sideReview||[])]);
  const rows=new Map();
  for(const [id,n] of table){
    const against=opponents.get(id)||[];
    const derive=(scores,off)=>{
      const positive=scores.get(id);
      const negative=off?'open':pick(against.map(k=>scores.get(k)));
      const usable=against.filter(k=>!off&&scores.get(k)!=='open');
      const active=positive!=='open';
      const pending=model.queue?.includes(id);
      const direction=off?'X':n.kind==='assumption'&&!usable.length?'H':active?usable.length?'C':'S':usable.length?'R':pending?'P':'U';
      return {coverage:positive,counterCoverage:negative,direction,usableCounters:usable};
    };
    const original=derive(before,false),live=derive(sim.states,sim.direct.has(id));
    const affected=sim.affected.has(id)||against.some(k=>sim.affected.has(k));
    const lost=['S','R','C'].includes(original.direction)&&['U','P','X'].includes(live.direction);
    rows.set(id,{id,original,...live,affected,lost,awaitingSourceCheck:suspended.has(id),review:!!(n.review||sim.review.has(id)||suspended.has(id)||model.alerts?.has(id)),
      disabled:sim.direct.has(id),counterRefs:[...against]});
  }
  return {...sim,rows,incidents,withdraw};
}
function marked(e,values){
  if(!e||e.cut)return e;
  const coverage=gradePartial(e,values);
  if(e.ref||e.blocked)return {...e,coverage};
  const op=e.all?'all':'any';
  return {[op]:e[op].map(x=>marked(x,values)),coverage};
}
function gradePartial(e,values){
  if(e.cut)return 'omitted';
  if(e.ref||e.blocked)return grade(e,values);
  if((e.all||e.any).some(x=>gradePartial(x,values)==='omitted'))return 'omitted';
  return grade(e,values);
}
function viable(e,scores){
  if(!e||e.blocked||grade(e,scores)==='open')return [];
  if(e.ref)return [e.ref];
  return (e.all||e.any).flatMap(x=>viable(x,scores));
}
export function stateOf(model,sim,id){
  const n=model.table.get(id),s=sim.rows.get(id);
  if(!n||!s)throw Error('找不到当前节点');
  const live=s.coverage==='open'?[]:viable(n.needs,sim.states);
  return {...s,activePremises:live.slice(0,80),premisesTruncated:live.length>80};
}
export function excerpt(model,sim,id,budget={depth:3,nodes:24,edges:48}){
  const expansion=engine.expand(model.graph,id,budget);
  const nodes=expansion.nodes.map(n=>{
    const row=stateOf(model,sim,n.id);
    const anchors=n.anchors.map(a=>({...a,disabled:row.disabled||sim.withdraw.sources.includes(a.source)}));
    return {...n,...row,anchors,...(n.needs?{needs:marked(n.needs,sim.states)}:{})};
  });
  const all=new Set(nodes.map(n=>n.id));
  const side=model.graph.links.filter(l=>all.has(l.to)).map(l=>({
    ...l,sourceUsable:sim.states.get(l.from)!=='open',targetDisabled:sim.direct.has(l.to),
    awaitingSourceCheck:sim.rows.get(l.from).awaitingSourceCheck||sim.rows.get(l.to).awaitingSourceCheck
  }));
  const opponents=[...new Set(side.filter(l=>l.rel==='contradicts'&&all.has(l.to)).map(l=>l.from))];
  let clipped=false;
  const counterIds=new Set(opponents.slice(0,12));
  for(const k of counterIds){
    const parent=model.table.get(k);
    if(!parent.needs)continue;
    const children=engine.expand(model.graph,k,{depth:1,nodes:32,edges:40});
    if(children.truncated&&children.frontier.some(x=>x.from===k))clipped=true;
    for(const edge of children.edges){
      if(counterIds.size===32){clipped=true;break;}
      counterIds.add(edge.to);
    }
  }
  const counters=[...counterIds].map(k=>{
    const n=model.table.get(k),s=stateOf(model,sim,k);
    return {...s,text:n.text,kind:n.kind,anchors:n.anchors.map(a=>({...a,disabled:s.disabled})),
      ...(n.needs?{needs:marked(n.needs,sim.states)}:{})};
  });
  return {...expansion,coverageScope:'effective-full-graph',nodes,side:side.slice(0,60),counters,
    truncated:clipped||expansion.truncated||side.length>60||opponents.length>12,
    omittedCounters:Math.max(0,opponents.length-12),omittedSide:Math.max(0,side.length-60)};
}
export function handoff(model,sim,{row,id,note,revision,detached=false,budget,branchId=id}){
  const line=model.rows[row];
  const subject=detached||!line.ids.includes(id)?line.ids[0]:id;
  const dependencies=subject?excerpt(model,sim,subject,budget):null;
  if(branchId&&branchId!==subject){
    const seen=new Set([subject]),links=new Map();
    for(const link of [...model.graph.projection.edges,...model.graph.excluded]){
      if(!links.has(link.from))links.set(link.from,[]);
      links.get(link.from).push(link.to);
    }
    for(const k of seen){
      for(const child of links.get(k)||[])seen.add(child);
      for(const link of sim.incidents.get(k)||[])if(link.to===k)seen.add(link.from);
    }
    if(!seen.has(branchId))throw Object.assign(Error('Select a premise or incoming side of the claim.'),{code:'unrelated_branch'});
  }
  const branch=branchId&&branchId!==subject?excerpt(model,sim,branchId,budget):null;
  const used=new Set([model.answer?.id]);
  for(const part of [dependencies,branch])if(part){
    for(const n of [...part.nodes,...part.counters])for(const a of n.anchors)used.add(a.source);
  }
  const selected=model.table.get(subject);
  const quote=selected?.anchors.find(a=>a.source===model.answer?.id)?.quote;
  return {version:'dag-handoff/2',semanticReview:'not_assessed',truth:'not_checked',reviewHint:model.alerts?.get(subject)||null,bundleId:model.bundle.bundleId,revision,index:revision-1,head:model.head,
    sourceSentence:quote??line.text,subject,selectedNode:branchId,separateLookup:detached,comment:note||null,
    simulatedWithdrawal:{nodes:[...sim.withdraw.nodes],sources:[...sim.withdraw.sources]},dependencies,branch,
    sources:model.doc.sources.filter(s=>used.has(s.id)).map(({id,role,sha256})=>({id,role,sha256,withdrawn:sim.withdraw.sources.includes(id)})),
    scope:'coverage 为模拟后的正向结构状态，original 为原图，counterCoverage 单列反证。U 是未知，P 未审。截断只限展示，状态按全图重算。文字和关系均待核验。'};
}
export function signalText(row){
  const flag=directions[row.direction];
  return [flag,row.coverage==='conditional'||row.counterCoverage==='conditional'?'有条件':'',row.affected?'受影响':'',row.lost?'已失据':''].filter(Boolean).join(' · ');
}
export function printHandoff(data){
  const show=v=>JSON.stringify(v);
  const text=['DAG Anything · 原句核对单','方向与事实未核实 · Semantic direction and truth not checked',data.reviewHint||'','材料包　'+data.bundleId+'　阅读版 '+data.revision+'　命令行 --at '+data.index,
    '待审原句　'+show(data.sourceSentence),'模拟撤回　'+show(data.simulatedWithdrawal),
    '批注　'+show(data.comment),'方向按提案关系计算，未认证真值。引用区间采用 UTF-16 左闭右开。'];
  const expression=e=>e.cut?'已截断':e.blocked?'回边隔离 '+e.target:e.ref?e.ref+'〔'+levelName[e.coverage]+'〕':
    (e.all?'同时需要':'任选一组')+'（'+(e.all||e.any).map(expression).join('，')+'）';
  for(const [label,fragment] of [['审读目标',data.dependencies],['当前查看',data.branch]]){
    if(!fragment)continue;
    text.push('',label+'　'+fragment.target);
    const seen=new Set();
    for(const n of [...fragment.nodes,...fragment.counters]){
      if(seen.has(n.id))continue;
      seen.add(n.id);
      text.push(n.id+'　'+signalText(n)+'　'+show(n.text),
        '  正向　'+levelName[n.original.coverage]+' → '+levelName[n.coverage]+'　反证　'+(n.counterRefs.length?levelName[n.counterCoverage]:'未登记'));
      if(n.note)text.push(n.lost||n.disabled||n.awaitingSourceCheck?'  历史解读，待核　'+show(n.note):'  提案解读　'+show(n.note));
      if(n.needs)text.push('  关系　'+expression(n.needs));
      if(n.usableCounters.length)text.push('  仍可用的反证　'+n.usableCounters.join('、'));
      for(const a of n.anchors)text.push('  '+(a.disabled?'停用 · ':'')+a.source+' ['+a.start+', '+a.end+') '+show(a.quote));
    }
    for(const l of fragment.side)text.push((l.awaitingSourceCheck?'旧版旁注待核　':!l.sourceUsable?'旁注来源不可用　':'旁注　')+l.from+' '+l.rel+' → '+l.to+' '+show(l.note||''));
    if(fragment.truncated)text.push('部分路径未展示。以上状态来自完整图，请保留工作区。');
  }
  text.push('',...data.sources.map(s=>s.id+' '+s.role+' '+s.sha256+(s.withdrawn?' 已试撤':'')));
  return text.join('\n')+'\n';
}
