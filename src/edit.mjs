import * as api from '../runtime/engine/src/index.mjs';
import {refs,exact,str,one} from '../runtime/engine/src/shared.mjs';
import {guardTicket,modelOf,packNext,requireValue,ticketOf} from './session.mjs';

function checkPending(ctx,id) {
  requireValue(ctx.frame.queue.includes(id),'not_pending','请选择待拆项，已经展开的分支需要先重审。','/id',3);
}
function excerpt(parts,s,quote,start) {
  str(quote,'/quote',600);
  const first=s.text.indexOf(quote);
  requireValue(first>=0,'quote_absent','来源中没有这段连续原文。','/quote');
  if (start===undefined) {
    requireValue(s.text.indexOf(quote,first+1)<0,'quote_ambiguous','原文多次命中，请核对上下文并给出 --start。','/start');
    start=first;
  }
  requireValue(Number.isSafeInteger(start)&&start>=0&&s.text.slice(start,start+quote.length)===quote,
    'quote_mismatch','起点与原文不一致。','/start');
  const end=start+quote.length;
  const part=parts.find(p=>p.source===s.id&&p.start<=start&&p.end>=end);
  requireValue(part,'cross_block','引文须处于一个完整片段内。请用 find 核对后分条引用。','/quote');
  let occurrence=0;
  for(let i=part.text.indexOf(quote);i>=0&&i<=start-part.start;i=part.text.indexOf(quote,i+1)) occurrence++;
  return {start,end,cite:{at:part.id,quote,occurrence}};
}
function nextSource(book) {
  const all=book.seed.sources.map(s=>s.id).concat(book.events.filter(e=>e.type==='source').map(e=>e.id));
  return 's'+(1+Math.max(0,...all.filter(id=>/^s\d+$/u.test(id)).map(id=>Number(id.slice(1)))));
}
function reusable(nodes,source,span,quote) {
  return nodes.find(n=>{
    const [a]=n.anchors;
    return ['evidence','observation'].includes(n.kind)&&n.anchors.length===1&&a.source===source&&a.start===span.start&&a.end===span.end&&n.text===quote;
  });
}
function fresh(nodes) {
  const ids=new Set(nodes.map(n=>n.id));
  let i=1;
  while(ids.has('excerpt'+i)) i++;
  return 'excerpt'+i;
}
export async function extend(state,ticket,edit) {
  const ctx=await modelOf(state);
  const id=guardTicket(ctx,ticket);
  exact(edit,'/edit',['relation','quote'],['ref','file','start','join','reason','by']);
  const {ref,file,quote,start,relation,join,reason,by='manual'}=edit;
  one(by,['manual','codex'],'/by');
  one(relation,['supports','contradicts','qualifies'],'/relation');
  requireValue(('ref'in edit)!==('file'in edit),'source_choice','引用已有来源或添加一个新文件，二选一。');
  if (reason!==undefined) str(reason,'/reason',300);
  const node=ctx.frame.doc.nodes.find(n=>n.id===id);
  const status=ctx.model.engineStatus.get(id);
  requireValue(status.kind==='claim'||status.kind==='gap','terminal','直接添加仅限主张或缺证项。','/id',3);
  const positive=relation==='supports';
  if (node.needs&&positive) requireValue(['all','any'].includes(join),'join','已有正向前提，请明确选 --join all 或 --join any。','/join');
  else requireValue(join===undefined,'join','只有追加正向前提时可以设置组合方式。','/join');
  let book=ctx.book;
  const source=file===undefined?ref:nextSource(book);
  if ('file'in edit) {
    exact(file,'/file',['title','text']);
    book=await api.revise(book,source,file);
  }
  const material=file===undefined?ctx.frame:await api.inspect(book);
  const s=material.doc.sources.find(s=>s.role==='source'&&s.id===source);
  requireValue(s,'source_ref','来源必须是已提供的材料编号。','/ref');
  const span=excerpt(material.parts,s,quote,start);
  const old=reusable(material.doc.nodes,source,span,quote);
  const key=old?.id??fresh(material.doc.nodes);
  const added=old?[]:[{id:key,kind:'evidence',text:quote,cite:[span.cite]}];
  const used=refs(node.needs);
  requireValue(!(positive?used.includes(key):material.doc.links.some(l=>l.from===key&&l.to===id&&l.rel===relation)),
    'repeated_edge','同一引用已用于这条关系。','/ref');
  const note=reason??({supports:'据指定引文增加一条支持提案。',contradicts:'指定引文与主张存在冲突，请核对方向。',qualifies:'按所引材料限定该主张的适用范围。'})[relation];
  if (!material.queue.includes(id)) book=await api.reopen(book,id,note);
  const pins=[span.cite.at,...new Set([...used,...(old?[key]:[])].filter(k=>k!==id).map(k=>'@'+k))];
  requireValue(pins.length<=api.limits.pins,'pin_limit','原关系过多，请使用局部提案。','/pins');
  const task=await api.prepare(book,[id],pins);
  const leaf={ref:key,rel:'supports',why:note};
  const needs=positive?(node.needs?{[join]:[node.needs,leaf]}:leaf):node.needs;
  const chosen=needs?{id,needs,...(node.needs&&node.note?{note:node.note}:{})}:
    {id,stop:'gap',note:node.kind==='gap'&&node.note?node.note:'没有登记正向依据，另见旁注。'};
  const reply={version:'dag-proposal/2',ticket:task.job.ticket,author:by,
    edits:[chosen],add:added,links:positive?[]:[{from:key,to:id,rel:relation,note}]};
  book=await api.apply(book,task.job,reply);
  return packNext(ctx,book,{type:'add',id,by,source,relation,join:join??null,excerpt:key,reused:Boolean(old),
    span:[span.start,span.end],block:span.cite.at});
}
export async function reopen(state,ticket,reason,retireCounters=false) {
  const ctx=await modelOf(state);
  const id=guardTicket(ctx,ticket);
  str(reason,'/reason',300);
  const book=await api.reopen(ctx.book,id,reason,retireCounters);
  return packNext(ctx,book,{type:'reopen',id});
}
export async function request(state,id,include=[],lang="zh",expectedTicket) {
  const ctx=await modelOf(state);
  const ticket=expectedTicket===undefined?ticketOf(ctx,id):expectedTicket;
  requireValue(guardTicket(ctx,ticket)===id,'wrong_target','Use a selection for this target.','/ticket',3);
  checkPending(ctx,id);
  requireValue(Array.isArray(include),'scope','Select a list of passage IDs.');
  const changed=new Set(ctx.book.events.filter(e=>e.type==='source').map(e=>e.id));
  requireValue(expectedTicket!==undefined||!include.some(block=>changed.has(String(block).split('.')[0])),
    'approval_required','Source changed. Run show and blocks again. Check stateId, then pass --expect @selection.json.','/include',3);
  requireValue(ctx.model.engineStatus.get(id)?.state!=='stale','stale_focus',
    'This excerpt is retired. Review the source locally and select a live claim.','/id',3);
  const {job,prompt}=await api.selected(ctx.book,id,include,lang);
  return {version:'dag-request/3',selection:ticket,job,prompt};
}
export async function submit(state,task,response) {
  exact(task,'/task',['version','selection','job','prompt']);
  requireValue(task.version==='dag-request/3','task_format','需要 ask 生成的任务文件。','/task/version');
  const ctx=await modelOf(state);
  const id=guardTicket(ctx,task.selection);
  checkPending(ctx,id);
  requireValue(ctx.model.engineStatus.get(id)?.state!=='stale','stale_focus','Retired excerpt. Start from a live claim.','/id',3);
  exact(task.job,'/job',['version','base','focus','include','lang','ticket']);
  const current=await api.selected(ctx.book,id,task.job.include,task.job.lang);
  requireValue(task.job.version===current.job.version&&task.job.base===ctx.book.head&&
    Array.isArray(task.job.focus)&&task.job.focus.length===1&&task.job.focus[0]===id&&
    task.job.ticket===current.job.ticket&&task.prompt===current.prompt,'task_mismatch',
    '任务正文、选择或版本与本地重算结果不符。','/task',3);
  const reply=typeof response==='string'?api.decode(response):response;
  const book=await api.apply(ctx.book,current.job,reply);
  // Keep legacy event replay independent of the naming rules for new proposals.
  requireValue(!reply.add.some(n=>/^(?:a|s[1-9]\d{0,5})$/u.test(n.id)),'reserved_source_id',
    'Use a node ID distinct from a and source IDs such as s1.','/add');
  return packNext(ctx,book,{type:'apply',id,by:reply.author,task:task.job.ticket});
}

export async function updateSource(state,source,file) {
  const ctx=await modelOf(state);
  requireValue(!ctx.readOnly,'read_only','Restore the current version before editing.','/state',3);
  requireValue(ctx.frame.doc.sources.some(s=>s.role==='source'&&s.id===source),
    'source_ref','Unknown source. Choose an existing ID or use add --file.','/source');
  requireValue(file!==null,'source_file','A replacement needs a file.','/file');
  const book=await api.revise(ctx.book,source,file);
  return packNext(ctx,book,{type:'source',id:ctx.frame.doc.targets[0],source});
}
export async function unknown(state,ticket,reason) {
  const ctx=await modelOf(state);
  const id=guardTicket(ctx,ticket);
  checkPending(ctx,id);
  str(reason,'/reason',300);
  requireValue(!ctx.sim.rows.get(id).counterRefs.length,'counter_present','Review the active counterevidence before recording a gap.');
  const {job}=await api.selected(ctx.book,id,[]);
  const reply={version:'dag-proposal/2',ticket:job.ticket,author:'manual',edits:[{id,stop:'gap',note:reason}],add:[],links:[]};
  return packNext(ctx,await api.apply(ctx.book,job,reply),{type:'gap',id});
}
