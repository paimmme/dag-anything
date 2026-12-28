import {validate} from './protocol.mjs';

function rewrite(expr,leaf,path='/needs') {
  if ('ref' in expr) return leaf(expr,path);
  const op=expr.all?'all':'any';
  return {[op]:expr[op].map((e,i)=>rewrite(e,leaf,path+'/'+op+'/'+i))};
}

function adjacency(ids,edges) {
  const out=new Map(ids.map(id=>[id,[]]));
  const back=new Map(ids.map(id=>[id,[]]));
  for (const {from,to} of edges) {
    out.get(from).push(to);
    back.get(to).push(from);
  }
  return {out,back};
}

export function closure(seeds,next) {
  const seen=new Set(seeds);
  for (const id of seen) for (const to of next.get(id)) seen.add(to);
  return seen;
}

// Both passes are iterative: knowledge depth is independent of expression nesting.
function components({out,back}) {
  const seen=new Set(), finish=[];
  for (const id of out.keys()) {
    if (seen.has(id)) continue;
    const stack=[{id,index:0}];
    seen.add(id);
    while (stack.length) {
      const frame=stack.at(-1), list=out.get(frame.id);
      if (frame.index===list.length) {
        finish.push(stack.pop().id);
      } else {
        const next=list[frame.index++];
        if (!seen.has(next)) {
          stack.push({id:next,index:0});
          seen.add(next);
        }
      }
    }
  }
  const membership=new Map(), cycles=[];
  seen.clear();
  for (const root of finish.reverse()) {
    if (seen.has(root)) continue;
    const members=[root];
    seen.add(root);
    for (const id of members) for (const parent of back.get(id)) {
      if (!seen.has(parent)) {
        members.push(parent);
        seen.add(parent);
      }
    }
    if (members.length===1 && !out.get(root).includes(root)) continue;
    const id='cycle-'+(cycles.length+1);
    for (const node of members) membership.set(node,id);
    let cursor=root;
    const steps=[], position=new Map();
    while (!position.has(cursor)) {
      position.set(cursor,steps.length);
      steps.push(cursor);
      cursor=out.get(cursor).find(n=>membership.get(n)===id);
    }
    const witness=steps.slice(position.get(cursor)).concat(cursor);
    cycles.push({id,members,witness});
  }
  return {membership,cycles};
}

function topology({out,back}) {
  const count=new Map(), order=[];
  for (const [id,deps] of out) {
    count.set(id,deps.length);
    if (!deps.length) order.push(id);
  }
  for (const id of order) for (const consumer of back.get(id)) {
    const left=count.get(consumer)-1;
    count.set(consumer,left);
    if (!left) order.push(consumer);
  }
  if (order.length!==out.size) throw new Error('Cycle remained in positive projection');
  return order;
}

const labels=['open','conditional','anchored'];
function scoreExpr(e,scores) {
  if (e.blocked) return 0;
  if (e.ref) return scores.get(e.ref);
  let result=e.all?2:0;
  for (const child of e.all??e.any) {
    const value=scoreExpr(child,scores);
    result=e.all?Math.min(result,value):Math.max(result,value);
  }
  return result;
}
function basis(n,roles,flag) {
  if (n.kind==='gap') return flag('explicit_gap',0);
  if (n.kind==='assumption') return flag(n.anchors.length?'assumption':'implicit_assumption',1);
  if (!n.needs && ['claim','step'].includes(n.kind)) return flag('missing_basis',0);
  if (!n.anchors.length) return n.needs?flag('unanchored_reading',1):flag('unanchored_basis',0);
  if (!['claim','step'].includes(n.kind) && n.anchors.every(a=>roles.get(a.source)==='answer')) {
    return ['definition','formula'].includes(n.kind)?flag('declared',1):flag('answer_only',0);
  }
  return 2;
}

export function evaluate({nodes,order},sources,withdrawn=new Set(),issues=[]) {
  const table=new Map(nodes.map(n=>[n.id,n]));
  const roles=new Map(sources.map(s=>[s.id,s.role]));
  const scores=new Map();
  for (const id of order) {
    const node=table.get(id);
    const cap=basis(node,roles,(code,value)=>{
      issues.push({id,code});
      return value;
    });
    const result=node.needs?Math.min(cap,scoreExpr(node.needs,scores)):cap;
    scores.set(id,withdrawn.has(id)?0:result);
  }
  return new Map(Array.from(scores,([id,score])=>[id,labels[score]]));
}

export async function compile(input) {
  const {nodes,links,sources,title,origin,targets}=await validate(input);
  const ids=nodes.map(n=>n.id), raw=[];
  for (const n of nodes) if (n.needs) rewrite(n.needs,({ref,rel,why},path)=>{
    raw.push({from:n.id,to:ref,rel,path,...(why?{why}:{})});
  });
  const graph=adjacency(ids,raw);
  const {membership,cycles}=components(graph);
  const edges=[],excluded=[],issues=[],reviewSeeds=new Set();
  const internal=(from,to)=>membership.has(from)&&membership.get(from)===membership.get(to);
  for (const edge of raw) {
    if (internal(edge.from,edge.to)) excluded.push({...edge,component:membership.get(edge.from)});
    else edges.push(edge);
  }
  for (const [id,component] of membership) {
    issues.push({id,code:'cycle_member',component});
    reviewSeeds.add(id);
  }
  for (const {from,to,rel} of links) {
    if (rel==='contradicts'||rel==='qualifies') {
      issues.push({id:to,code:rel,related:from});
      reviewSeeds.add(to);
    }
  }
  const review=closure(reviewSeeds,graph.back);
  const order=topology(adjacency(ids,edges));
  for (const n of nodes) {
    if (n.needs && membership.has(n.id)) n.needs=rewrite(n.needs,({ref,...leaf})=>
      internal(n.id,ref)?{blocked:'cycle',component:membership.get(n.id),target:ref,...leaf}:{ref,...leaf});
  }
  const projection={nodes,edges,order};
  const coverage=evaluate(projection,sources,new Set(),issues);
  for (const n of nodes) {
    n.coverage=coverage.get(n.id);
    n.review=review.has(n.id);
  }
  return {version:'dag-projection/1',title,origin,targets,sources,projection,links,cycles,excluded,issues};
}

export function summary(g) {
  const coverage={anchored:0,conditional:0,open:0};
  const {nodes,edges}=g.projection;
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for (const n of nodes) coverage[n.coverage]++;
  const review=nodes.filter(n=>n.review).length;
  const targets=g.targets.map(id=>({id,coverage:byId.get(id).coverage,review:byId.get(id).review}));
  return {valid:true,ready:coverage.anchored===nodes.length&&!review,title:g.title,origin:g.origin,
    nodes:nodes.length,edges:edges.length,coverage,review,targets,links:g.links.length,
    excluded:g.excluded.length,cycles:g.cycles,issues:g.issues};
}

