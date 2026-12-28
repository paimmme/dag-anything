import {requireThat} from './protocol.mjs';
import {closure,evaluate} from './graph.mjs';

function known(index,id,path) {
  requireThat(index.has(id),'unknown_ref',path,'Unknown reference '+String(id));
}

export function impact(g,{nodes=[],sources=[]}={}) {
  const {nodes:items,edges,order}=g.projection;
  const back=new Map(items.map(n=>[n.id,[]]));
  const docs=new Set(g.sources.map(s=>s.id));
  requireThat(Array.isArray(nodes)&&Array.isArray(sources)&&(nodes.length+sources.length)>0,
    'selection','/','Select at least one node or source');
  for (const id of nodes) known(back,id,'/nodes');
  for (const id of sources) known(docs,id,'/sources');
  const direct=new Set(nodes), sourceSet=new Set(sources);
  for (const n of items) if (n.anchors.some(a=>sourceSet.has(a.source))) direct.add(n.id);
  for (const {from,to} of [...edges,...g.excluded]) back.get(to).push(from);
  const affected=closure(direct,back);
  const related=g.links.filter(l=>affected.has(l.from)||affected.has(l.to));
  const sideReview=closure(related.map(l=>affected.has(l.from)?l.to:l.from),back);
  const next=evaluate({nodes:items,order},g.sources,direct);
  const changes=[];
  for (const {id,coverage:before} of items) {
    const after=next.get(id);
    if (before!==after) changes.push({id,before,after});
  }
  return {direct:[...direct],affected:[...affected],changes,related,sideReview:[...sideReview],
    targets:g.targets.map(id=>({id,affected:affected.has(id),sideReview:sideReview.has(id),after:next.get(id)}))};
}

export function expand(g,target,{depth=4,nodes=100,edges=250}={}) {
  for (const [k,v] of Object.entries({depth,nodes,edges})) {
    requireThat(Number.isSafeInteger(v)&&v>=(k==='nodes'?1:0),'budget','/'+k,'Invalid budget');
  }
  const index=new Map(g.projection.nodes.map(n=>[n.id,n]));
  known(index,target,'/target');
  const selected=new Map([[target,0]]), output=[], visible=[], frontier=[];
  for (const [id,distance] of selected) {
    const item={...index.get(id),distance};
    let stop=distance>=depth?'depth':null;
    function cut(reason,path,count) {
      const marker={cut:reason,path,count};
      frontier.push({from:id,...marker});
      return marker;
    }
    function visit(expr,path) {
      if (stop) return cut(stop,path,1);
      if (visible.length>=edges) {
        stop='edges';
        return cut(stop,path,1);
      }
      if (expr.ref||expr.blocked) {
        if (expr.blocked) {
          visible.push({from:id,blocked:'cycle',target:expr.target,path,rel:expr.rel});
          return expr;
        }
        if (!selected.has(expr.ref)) {
          if (selected.size>=nodes) {
            stop='nodes';
            return cut(stop,path,1);
          }
          selected.set(expr.ref,distance+1);
        }
        visible.push({from:id,to:expr.ref,path,rel:expr.rel});
        return expr;
      }
      const op=expr.all?'all':'any', group=expr[op], parts=[];
      for (let i=0;i<group.length;i++) {
        const next=path+'/'+op+'/'+i;
        if (stop||visible.length>=edges) {
          stop??='edges';
          parts.push(cut(stop,next,group.length-i));
          break;
        }
        parts.push(visit(group[i],next));
      }
      return {[op]:parts};
    }
    if (item.needs) item.needs=visit(item.needs,'/needs');
    output.push(item);
  }
  return {target,budget:{depth,nodes,edges},coverageScope:'full',truncated:!!frontier.length,
    nodes:output,edges:visible.filter(e=>!e.blocked),excluded:visible.filter(e=>e.blocked),frontier};
}
