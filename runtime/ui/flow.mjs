import * as engine from '../engine/core/index.mjs';
import * as desk from './review.mjs';

export const limit=20*1024*1024;
export const plainParts=sources=>sources.map(({id,title,text,role})=>({id,title,text,role}));
export const answerOf=sources=>sources.find(s=>s.role==='answer');
export function required(ok,msg) {if(!ok)throw Error(msg);}
export function empty() {
  return {parts:[{id:'a',role:'answer',title:'我的回复',text:''}],serial:0,reply:'',scope:null};
}
export function fromBundle(bundle,documents=[]) {
  const draft=empty();
  draft.parts=plainParts(bundle.sources);
  const ids=[...draft.parts,...documents.flatMap(d=>d.sources)].map(s=>s.id);
  draft.serial=Math.max(0,...ids.map(id=>/^s\d{1,7}$/.test(id)?Number(id.slice(1)):0));
  return draft;
}
export function checkInput(parts) {
  desk.checkSources(parts);
  required(answerOf(parts)?.text.trim(),'请先粘贴一条 AI 回复。');
  for(const p of parts) {
    required(p.title.trim(),p.id+' 还没有名称。');
    required(p.text.trim(),'请填写“'+p.title+'”的内容，或移除这份空来源。');
    required(!p.text.includes('\0'),p.title+' 含空字节，请使用 UTF-8 纯文本。');
  }
}
function complexity(raw){
  let depth=0,quote=false;
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(quote&&c==='\\'){i++;continue;}
    if(c==='"'){quote=!quote;continue;}
    if(quote)continue;
    if(c==='{'||c==='[')required(++depth<=160,'JSON 嵌套过深，请拆分后重试。');
    if(c==='}'||c===']')depth--;
  }
}
export function parse(value){
  required(new TextEncoder().encode(value).length<=limit,'文件超过工作区容量，请分段。');
  const raw=value.trim();
  const fence=raw.match(/^```(?:json)?\s*\n([\s\S]+?)\n\s*```$/i);
  const content=fence?fence[1]:raw;
  complexity(content);
  const data=engine.parseJSON(content);
  required(data&&typeof data==='object'&&!Array.isArray(data),'需要一个完整 JSON 对象。');
  if(!['dag-reader/2','dag-studio/2'].includes(data.version))desk.sizeGuard(content);
  return data;
}
export function positions(text,quote,max=60) {
  const at=[];
  if(!quote)return at;
  let index=0;
  while(at.length<max&&(index=text.indexOf(quote,index))!==-1)at.push(index++);
  return at;
}
export async function checked(doc) {
  desk.sizeGuard(JSON.stringify(doc));
  const m=await desk.inspect(doc);
  required(m.rows.length>0,'找不到可以阅读的原句或步骤。');
  return m;
}
function ensureDraft(d){
  const id=/^[A-Za-z][A-Za-z0-9_.-]{0,95}$/;
  required(d&&Number.isSafeInteger(d.serial)&&d.serial>=0&&d.serial<1e9&&typeof d.reply==='string','工作区草稿不完整。');
  required(Array.isArray(d.parts)&&d.parts.length<=40&&new Set(d.parts.map(p=>p.id)).size===d.parts.length,'来源编号重复或数量无效。');
  for(const p of d.parts)required(typeof p.id==='string'&&id.test(p.id)&&['answer','source','generated'].includes(p.role)&&typeof p.title==='string'&&typeof p.text==='string','草稿中的来源格式有误。');
  required(d.parts.filter(p=>p.role==='answer').length<=1,'不能混放两条回复。');
}
export async function restore(value,fromBook=false) {
  required(value.version==='dag-reader/2'&&['write','handoff','read'].includes(value.screen),'无法识别工作区版本。');
  const {session,draft,screen,revision,position}=value;
  ensureDraft(draft);
  required(typeof revision==='boolean'&&(!revision||(screen==='write'&&session)),'材料修订状态不符。');
  required(screen!=='write'||!!answerOf(draft.parts),'工作区缺少待审答复栏。');
  required(!session||screen!=='write'||revision,'请使用来源修订状态，不能直接改写已审读的答复。');
  let current=null,archive=null,bundle=null;
  if(session){
    if(!fromBook)desk.sizeGuard(JSON.stringify(session));
    archive=await desk.restore(session);
    current=await checked(archive.versions[archive.index].doc);
    required(Number.isSafeInteger(position?.row)&&current.rows[position.row]&&Array.isArray(position.path)&&position.path.length<=current.table.size&&position.path.every(id=>current.table.has(id)),'保存的阅读位置不匹配。');
    const first=position.path[0];
    required(!first||position.detached||current.rows[position.row].ids.includes(first),'该路径不属于所选句。');
    for(let i=1;i<position.path.length;i++){
      const a=position.path[i-1],b=position.path[i];
      const g=current.graph;
      required(g.projection.edges.some(e=>e.from===a&&e.to===b)||g.excluded.some(e=>e.from===a&&e.to===b)||g.links.some(e=>e.from===a&&e.to===b||e.from===b&&e.to===a),'路径中存在未连接的前提。');
    }
    if(revision){
      const fixed=list=>plainParts(list.filter(s=>s.role!=='source'));
      required(JSON.stringify(fixed(draft.parts))===JSON.stringify(fixed(current.doc.sources))&&archive.index===archive.versions.length-1,'旧版或待审原文不可在来源修订中更改。');
    }else required(JSON.stringify(plainParts(draft.parts))===JSON.stringify(plainParts(current.doc.sources)),'工作区材料与当前版本不符。');
  }
  required(screen!=='read'||current,'缺少审读会话。');
  if(screen==='handoff'){
    checkInput(draft.parts);
    bundle=await engine.pack(plainParts(draft.parts));
  }
  if(draft.scope){
    const a=answerOf(draft.parts),s=draft.scope;
    required(a&&typeof s.quote==='string'&&Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=0&&s.end<=a.text.length&&s.start<s.end&&a.text.slice(s.start,s.end)===s.quote,'重点句不属于该答复。');
  }
  return {current,archive,bundle};
}
