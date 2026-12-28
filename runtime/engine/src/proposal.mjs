import {anchorAt} from './blocks.mjs';
import {array,exact,limits,must,str,one,refs,terminal,pending} from './shared.mjs';

const positive=['supports','requires','defines','assumes','uses','reports','computes','prerequisite'];
const side=['contradicts','qualifies','context','feedback','quotes'];
const implied={definition:'defines',assumption:'assumes',axiom:'assumes',formula:'uses',rule:'uses',
  observation:'reports',evidence:'reports',gap:'requires',step:'computes'};

function citations(items,window,path) {
  return array(items,path,8,1).map((spec,i)=>anchorAt(spec,window,path+'/'+i));
}
function distinct(anchors) {
  return [...new Map(anchors.map(a=>[[a.source,a.start,a.end].join(':'),a])).values()];
}
function validateRoot(node,path,frame) {
  const {kind,anchors,note}=node;
  if (['claim','step'].includes(kind)) {
    must(anchors.length||(node.needs&&note),'no_anchor',path,'中间结论需定位。未定位的推断需同时写出 needs 和 note');
    return;
  }
  if (kind==='axiom') must(note,'axiom_scope',path+'/note','注明采用公理的体系及适用范围');
  if (kind==='gap'||kind==='assumption') return;
  must(anchors.length,'no_anchor',path+'/cite','此根必须能定位到本次材料');
  if (kind==='evidence'||kind==='observation') {
    const [answer,...sources]=frame.bundle.sources;
    must(anchors.every(a=>sources.some(s=>s.id===a.source)),'self_evidence',path+'/cite','回答不能作为自己的实测或文献证据');
    must(anchors.every(a=>sources.find(s=>s.id===a.source).text.trim()!==answer.text.trim()),
      'echo_source',path+'/cite','材料与回答全文相同，不能作为独立证据');
  }
}

function parseNeeds(raw,kinds,path,budget,level=0) {
  must(level<=12&&++budget.count<=240,'expression_limit',path,'一次提案的关系过深或过多，请留待下一层');
  if (typeof raw==='string') raw={ref:raw,rel:implied[kinds.get(raw)]??'supports'};
  if (raw&&typeof raw==='object'&&('all'in raw||'any'in raw)) {
    const op='all'in raw?'all':'any';
    exact(raw,path,[op]);
    const children=array(raw[op],path+'/'+op,36,2)
      .map((e,i)=>parseNeeds(e,kinds,path+'/'+op+'/'+i,budget,level+1));
    const keys=children.map(e=>e.ref?[e.ref,e.rel].join(':'):JSON.stringify(e));
    must(new Set(keys).size===keys.length,'repeated_branch',path,'同组中不能把相同引用重复计作两个条件');
    return {[op]:children};
  }
  exact(raw,path,['ref','rel'],['why']);
  must(kinds.has(raw.ref),'unknown_ref',path+'/ref','只能复用本次可见的结点或新 ID');
  one(raw.rel,positive,path+'/rel');
  if ('why'in raw) str(raw.why,path+'/why',300);
  return {...raw};
}
function normalized(text) {
  return text.normalize('NFKC').trim().replace(/\s+/gu,' ').replace(/[。.!?！？]+$/u,'');
}
function rejectClones(frame,added) {
  const keys=new Map();
  function fingerprint(n) {
    const spans=n.anchors.map(a=>[a.source,a.start,a.end].join(':')).sort();
    return JSON.stringify([n.kind,normalized(n.text),spans]);
  }
  for (const n of frame.nodes) keys.set(fingerprint(n),n.id);
  for (const [i,n] of added.entries()) {
    const key=fingerprint(n);
    must(!keys.has(key),'duplicate_node','/add/'+i,'同一陈述与定位已存在，请复用 '+keys.get(key));
    if (pending(n)) {
      const copy=frame.nodes.find(m=>m.kind==='claim'&&normalized(m.text)===normalized(n.text));
      must(!copy,'no_progress','/add/'+i,'待拆项与已有主张重复，请直接复用 '+copy?.id);
    }
    keys.set(key,n.id);
  }
}

function scopeAndDepth(nodes,focus,added,links) {
  const table=new Map(nodes.map(n=>[n.id,n]));
  const fresh=new Set(added.map(n=>n.id));
  const used=new Map(focus.map(id=>[id,table.get(id).depth]));
  const neighborhood=new Set(focus);
  for (const [id,d] of used) {
    for (const ref of refs(table.get(id).needs)) {
      neighborhood.add(ref);
      if (fresh.has(ref)&&!used.has(ref)) used.set(ref,d+1);
    }
  }
  for (const [i,l] of links.entries()) {
    must(neighborhood.has(l.from)||neighborhood.has(l.to),'link_scope','/links/'+i,'旁注必须直接涉及本轮选择或其所用依据');
    for (const id of [l.from,l.to]) if (fresh.has(id)&&!used.has(id)) used.set(id,1);
  }
  for (const [id,d] of used) {
    for (const ref of refs(table.get(id).needs)) if (fresh.has(ref)&&!used.has(ref)) used.set(ref,d+1);
  }
  for (const [i,n] of added.entries()) {
    must(used.has(n.id),'unattached','/add/'+i,'游离结点没有参与本次分解');
    n.depth=used.get(n.id);
    must(n.depth<=limits.depth,'depth_limit','/add/'+i,'达到分解深度，请以根或缺口终止');
  }
}

function guardContradictions(nodes,links,previous) {
  const table=new Map(nodes.map(n=>[n.id,n]));
  for (const [i,l] of links.entries()) {
    if (l.rel!=='contradicts') continue;
    const origin=table.get(l.from), target=table.get(l.to);
    const backward=origin.anchors.some(a=>a.source==='a')&&target.anchors.length&&
      target.anchors.every(a=>a.source!=='a')&&!target.needs;
    must(!backward,'direction','/links/'+i,'反证由材料指向被质疑的主张。请核对方向');
    const seen=new Set([l.to]);
    for (const id of seen) for (const to of refs(table.get(id).needs)) seen.add(to);
    const path=i<previous?'/edits':'/links/'+(i-previous);
    must(!seen.has(l.from),'counter_as_support',path,'反证 '+l.from+' 不能同时作为 '+l.to+' 的正向推导依据');
    const span=a=>[a.source,a.start,a.end].join(':');
    const pro=new Set([...seen].flatMap(id=>table.get(id).anchors.filter(a=>a.source!=='a').map(span)));
    if(!origin.needs)must(!origin.anchors.some(a=>pro.has(span(a))),'counter_alias',path,
      '同一引文直接用于支持和反驳，不能仅换一个节点编号。请明确区分两条原文与解释');
  }
}

export function patch(frame,task,proposal) {
  exact(proposal,'',['version','ticket','author','edits','add','links']);
  must(proposal.version==='dag-proposal/2','proposal_version','/version','只接受 dag-proposal/2');
  must(proposal.ticket===task.job.ticket,'bad_ticket','/ticket','回复与当前任务不匹配，请核对版本和结论');
  one(proposal.author,['codex','manual','fixture'],'/author');
  const {edits,add,links}=proposal, focus=task.job.focus;
  array(edits,'/edits',focus.length,focus.length);
  array(add,'/add',limits.added);
  array(links,'/links',48);
  must(frame.nodes.length+add.length<=limits.nodes&&frame.links.length+links.length<=limits.links,
    'graph_limit','/add','图已达容量上限');
  const current=new Map(frame.nodes.map(n=>[n.id,n]));
  const window=new Map(task.data.blocks.map(p=>[p.id,frame.parts.find(v=>v.id===p.id)]));
  const kinds=new Map(task.data.existing.map(n=>[n.id,n.kind]));
  const budget={count:0};
  for (const [i,e] of edits.entries()) {
    const path='/edits/'+i;
    exact(e,path,['id'],['needs','stop','note','cite']);
    must(focus.includes(e.id)&&!kinds.has(e.id),'edit_scope',path+'/id','只可逐一处理选中的 ID，每项一次');
    must(('needs'in e)!==('stop'in e),'edit_shape',path,'必须在 needs 与 stop 中二选一');
    if ('stop'in e) {
      one(e.stop,terminal,path+'/stop');
      str(e.note,path+'/note',600);
    } else {
      must(!('cite'in e),'edit_anchor',path,'引用新依据请通过 add，不得改动原句');
      if ('note'in e) str(e.note,path+'/note',600);
    }
    kinds.set(e.id,e.stop??'claim');
  }
  for (const [i,n] of add.entries()) {
    const path='/add/'+i;
    exact(n,path,['id','kind','text'],['cite','needs','note']);
    must(typeof n.id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(n.id)&&!/^q\d+$/u.test(n.id),
      'new_id',path+'/id','新 ID 请用独立英文名，不得占用题号');
    must(!current.has(n.id)&&!kinds.has(n.id),'id_collision',path+'/id','ID 已存在，请复用或换名');
    one(n.kind,[...terminal,'claim','step'],path+'/kind');
    str(n.text,path+'/text',600);
    if ('note'in n) str(n.note,path+'/note',600);
    must(!terminal.includes(n.kind)||!('needs'in n),'terminal',path+'/needs','根不能再附推导');
    must(n.kind!=='step'||'needs'in n,'missing_needs',path+'/needs','步骤必须给出所依赖的结点');
    kinds.set(n.id,n.kind);
  }
  const added=add.map((n,i)=>{
    const path='/add/'+i;
    const anchors='cite'in n?distinct(citations(n.cite,window,path+'/cite')):[];
    const node={id:n.id,kind:n.kind,text:n.text,anchors,...(n.note?{note:n.note}:{})};
    if ('needs'in n) node.needs=parseNeeds(n.needs,kinds,path+'/needs',budget);
    validateRoot(node,path,frame);
    return node;
  });
  rejectClones(frame,added);
  const changes=new Map();
  for (const [i,e] of edits.entries()) {
    const path='/edits/'+i;
    const old=current.get(e.id);
    const n={id:e.id,text:old.text,kind:kinds.get(e.id),depth:old.depth,anchors:old.anchors};
    if (e.note) n.note=e.note;
    if (e.stop) {
      const extra='cite'in e?distinct(citations(e.cite,window,path+'/cite')):[];
      validateRoot({...n,anchors:extra.length?extra:n.anchors},path,frame);
      n.anchors=distinct([...old.anchors,...extra]);
    } else {
      n.needs=parseNeeds(e.needs,kinds,path+'/needs',budget);
    }
    changes.set(n.id,n);
  }
  const nodes=frame.nodes.map(n=>changes.get(n.id)??n).concat(added);
  const unique=new Set(frame.links.map(l=>[l.from,l.to,l.rel].join(':')));
  for (const [i,l] of links.entries()) {
    const path='/links/'+i;
    exact(l,path,['from','to','rel','note']);
    one(l.rel,side,path+'/rel');
    str(l.note,path+'/note',600);
    must(kinds.has(l.from)&&kinds.has(l.to)&&l.from!==l.to,'side_ref',path,'旁注两端应为不同的可见 ID');
    const key=[l.from,l.to,l.rel].join(':');
    must(!unique.has(key),'duplicate_link',path,'该旁注已存在');
    unique.add(key);
  }
  scopeAndDepth(nodes,focus,added,links);
  const allLinks=[...frame.links,...links];
  guardContradictions(nodes,allLinks,frame.links.length);
  return {...frame,nodes,links:allLinks,author:proposal.author};
}
