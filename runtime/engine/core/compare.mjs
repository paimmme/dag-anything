import {compile,closure} from './graph.mjs';

function key(item) {
  return JSON.stringify(item,(_,value)=>{
    if (!value || Array.isArray(value) || typeof value!=='object') return value;
    return Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]]));
  });
}
function byId(items) {
  return new Map(items.map(n=>[n.id,n]));
}
function changes(oldList,newList) {
  const old=byId(oldList), next=byId(newList);
  const added=[],removed=[],edited=[];
  for (const [id,item] of old) {
    if (!next.has(id)) removed.push(id);
    else if (key(item)!==key(next.get(id))) edited.push(id);
  }
  for (const id of next.keys()) if (!old.has(id)) added.push(id);
  return {added,removed,edited};
}
function subtract(left,right) {
  const counts=new Map();
  for (const item of right) {
    const k=key(item);
    counts.set(k,(counts.get(k)??0)+1);
  }
  return left.filter(item=>{
    const k=key(item);
    if (!counts.get(k)) return true;
    counts.set(k,counts.get(k)-1);
    return false;
  });
}
function footprint(g,nodeIds,sourceIds,linkChanges) {
  const back=new Map(g.projection.nodes.map(n=>[n.id,[]]));
  const direct=new Set([...nodeIds].filter(id=>back.has(id)));
  for (const n of g.projection.nodes) if (n.anchors.some(a=>sourceIds.has(a.source))) direct.add(n.id);
  for (const e of [...g.projection.edges,...g.excluded]) back.get(e.to).push(e.from);
  const affected=closure(direct,back);
  const related=new Set(linkChanges.map(e=>e.to));
  for (const l of g.links) {
    if (affected.has(l.from)) related.add(l.to);
    if (affected.has(l.to)) related.add(l.from);
  }
  return {direct,affected,review:closure(related,back)};
}
const union=(a,b)=>[...new Set([...a,...b])];

export async function compare(before,after) {
  const [old,next]=await Promise.all([compile(before),compile(after)]);
  const records=g=>g.sources.map(({id,title,role,sha256})=>({id,title,role,sha256}));
  const raw=d=>d.nodes.map(n=>({...n,anchors:n.anchors??[]}));
  const sources=changes(records(old),records(next));
  const nodes=changes(raw(before),raw(after));
  const links={removed:subtract(old.links,next.links),added:subtract(next.links,old.links)};
  const nodeIds=new Set(Object.values(nodes).flat()), sourceIds=new Set(Object.values(sources).flat());
  // Deleted paths still matter even if no new edge points to the removed evidence.
  const a=footprint(old,nodeIds,sourceIds,links.removed);
  const b=footprint(next,nodeIds,sourceIds,links.added);
  const oldNodes=byId(old.projection.nodes), statusChanges=[];
  const status=n=>({coverage:n.coverage,review:n.review});
  for (const n of next.projection.nodes) {
    const prev=oldNodes.get(n.id);
    if (prev&&(prev.coverage!==n.coverage||prev.review!==n.review)) {
      statusChanges.push({id:n.id,before:status(prev),after:status(n)});
    }
  }
  return {sources,nodes,links,targets:{before:old.targets,after:next.targets},
    metadataChanged:old.title!==next.title||key(old.origin)!==key(next.origin),
    direct:union(a.direct,b.direct),affected:union(a.affected,b.affected),
    sideReview:union(a.review,b.review),statusChanges};
}
