import * as engine from '../engine/core/index.mjs';

export const limits={file:8*1024*1024,text:240000,nodes:2400,rows:3200,sources:40,versions:24};
function ensure(ok,message){
  if(!ok)throw new Error(message);
}
function keys(value,fields){
  ensure(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===fields.length && fields.every(k=>Object.hasOwn(value,k)),'会话字段不完整或含未知字段');
}
export function sizeGuard(value){
  const bytes=new TextEncoder().encode(value).length;
  ensure(bytes<=limits.file,'文件超过 8 MiB，请改用 CLI 或分段处理');
}
export function checkSources(sources){
  ensure(Array.isArray(sources)&&sources.length<=limits.sources,'每包最多 40 份文本');
  ensure(sources.reduce((n,s)=>n+(s?.text?.length||0),0)<=limits.text,'原文合计超过 24 万个 UTF-16 单元，请分段处理');
  ensure(sources.every(s=>s?.title?.length<=256),'每份材料的标题最多 256 个字符');
  ensure(sources.filter(s=>s?.role==='answer').length<=1,'一次只读一份答复。请将其他答复作为对照材料');
}
export async function bundleOf(doc){
  checkSources(doc.sources);
  return engine.pack(doc.sources.map(({id,title,role,text})=>({id,title,role,text})));
}
function checkComplexity(doc){
  ensure(Array.isArray(doc.links)&&doc.links.length<=4000,'旁注过多或格式不正确');
  ensure(Array.isArray(doc.nodes)&&doc.nodes.length<=limits.nodes,'缺少节点或超过 2400 项');
  let anchors=0,parts=0;
  for(const node of doc.nodes){
    anchors+=node?.anchors?.length||0;
    const queue=node?.needs?[node.needs]:[];
    for(const part of queue){
      ensure(++parts<=12000,'提案的前提过多，请分段');
      const group=part?.all??part?.any;
      if(Array.isArray(group)){
        ensure(group.length<=1000,'同一组条件过多，请分段');
        queue.push(...group);
      }
    }
  }
  ensure(anchors<=8000,'锚点过多，请分段');
}
function segments(text){
  const rows=[];
  let start=0;
  function emit(end){
    if(!text.slice(start,end).trim())return;
    rows.push({text:text.slice(start,end),start,end,ids:[]});
    start=end;
  }
  for(const m of text.matchAll(/[。！？!?；;]+[”’」》）"]*|\.(?=\s|$)|[\r\n]+/gu))emit(m.index+m[0].length);
  emit(text.length);
  if(start<text.length){
    rows.at(-1).text+=text.slice(start);
    rows.at(-1).end=text.length;
  }
  ensure(rows.length<=limits.rows,'分句过多，请分段导入或使用 CLI');
  return rows;
}
export function reading(graph){
  const answer=graph.sources.find(s=>s.role==='answer');
  const table=new Map(graph.projection.nodes.map(n=>[n.id,n]));
  const targets=new Set(graph.targets);
  let rows;
  if(answer){
    rows=segments(answer.text);
    let count=0;
    for(const n of table.values())for(const a of n.anchors)if(a.source===answer.id){
      let lo=0,hi=rows.length;
      while(lo<hi){
        const i=(lo+hi)>>1;
        if(rows[i].end<=a.start)lo=i+1;
        else hi=i;
      }
      for(let i=lo;i<rows.length&&rows[i].start<a.end;i++){
        ensure(++count<=30000,'跨句引用过多，请缩小提案');
        if(!rows[i].ids.includes(n.id))rows[i].ids.push(n.id);
      }
    }
    for(const row of rows)row.ids.sort((a,b)=>Number(targets.has(b))-Number(targets.has(a)));
  }else{
    const steps=[...table.values()].filter(n=>n.kind==='step'||targets.has(n.id));
    rows=steps.map(n=>({text:n.text,ids:[n.id]}));
  }
  const assigned=new Set(rows.flatMap(r=>r.ids));
  const extra=graph.targets.filter(id=>!assigned.has(id));
  return {answer,table,rows,extra};
}
export async function inspect(doc){
  checkSources(doc.sources);
  checkComplexity(doc);
  const graph=await engine.compile(doc);
  const bundle=await bundleOf(doc);
  return {doc,graph,bundle,repeats:repeated(doc),summary:engine.summary(graph),...reading(graph)};
}
export function coverage(graph,withdraw){
  const states=new Map(graph.projection.nodes.map(n=>[n.id,n.coverage]));
  const delta=withdraw.nodes.length+withdraw.sources.length?engine.impact(graph,withdraw):null;
  for(const change of delta?.changes||[])states.set(change.id,change.after);
  return {states,delta,affected:new Set(delta?.affected),direct:new Set(delta?.direct),review:new Set(delta?.sideReview)};
}
const indexes=new WeakMap();
export function origins(model,id){
  const {graph,table}=model;
  const visited=new Set([id]),seen=new Set(),list=[];
  let next=indexes.get(graph);
  if(!next){
    next=new Map();
    for(const edge of graph.projection.edges){
      if(!next.has(edge.from))next.set(edge.from,[]);
      next.get(edge.from).push(edge.to);
    }
    indexes.set(graph,next);
  }
  for(const n of visited){
    for(const a of table.get(n).anchors){
      const key=JSON.stringify([a.source,a.start,a.end]);
      if(!seen.has(key))list.push({anchor:a,node:n});
      seen.add(key);
    }
    for(const child of next.get(n)||[])visited.add(child);
  }
  return list;
}
export function candidates(lost,sources){
  const result=[];
  let budget=32000000;
  for(const {id,old:a} of lost){
    const matches=[];
    let partial=false;
    for(const s of sources.filter(s=>s.role==='source')){
      budget-=s.text.length;
      if(budget<0){partial=true;break;}
      let at=0;
      while((at=s.text.indexOf(a.quote,at))!==-1){
        if(matches.length===20){partial=true;break;}
        matches.push({source:s.id,start:at,end:at+a.quote.length});
        at++;
      }
    }
    result.push({id,old:a,matches,partial});
  }
  return result;
}
export function entry(doc){
  return {doc,notes:[],withdraw:{nodes:[],sources:[]}};
}
export function archive(versions,index){
  return {version:'dag-desk/1',versions,index};
}
export async function restore(data){
  keys(data,['version','versions','index']);
  const {versions,index}=data;
  ensure(data.version==='dag-desk/1'&&Array.isArray(versions)&&versions.length>0&&versions.length<=limits.versions,'不支持此会话版本或长度');
  ensure(Number.isSafeInteger(index)&&index>=0&&index<versions.length,'无效的版本索引');
  let initial;
  for(const item of versions){
    keys(item,['doc','notes','withdraw']);
    const {answer,rows,graph}=await inspect(item.doc);
    if(item===versions[0])initial=answer?.sha256;
    ensure(initial===answer?.sha256,'不同待审原文不能混入同一会话');
    keys(item.withdraw,['nodes','sources']);
    for(const values of [item.withdraw.sources,item.withdraw.nodes])ensure(Array.isArray(values)&&new Set(values).size===values.length,'撤回清单无效');
    coverage(graph,item.withdraw);
    const seen=new Set();
    ensure(Array.isArray(item.notes),'无效的批注清单');
    for(const note of item.notes){
      keys(note,['row','tag','body']);
      ensure(Number.isSafeInteger(note.row)&&rows[note.row]&&!seen.has(note.row)&&typeof note.body==='string'&&note.body.trim()&&note.body.length<=3000&&
        ['待补证','保留','改写','搁置'].includes(note.tag),'无效的批注或原句位置');
      seen.add(note.row);
    }
  }
  return {versions,index};
}
export function repeated(doc){
  const index=new Map(doc.sources.map(s=>[s.id,s]));
  const found=[];
  let budget=40000000;
  for(const n of doc.nodes)for(const a of n.anchors||[]){
    const s=index.get(a.source);
    if(s.role!=='source')continue;
    budget-=s.text.length;
    if(budget<0)return {found,partial:true};
    const first=s.text.indexOf(a.quote);
    if(first!==a.start||s.text.indexOf(a.quote,first+1)!==-1){
      found.push({id:n.id,anchor:a});
    }
  }
  return {found,partial:false};
}
