import {constants as flags} from 'node:fs';
import {open,lstat,mkdir,realpath,writeFile} from 'node:fs/promises';
import {dirname,resolve,join,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {stdin} from 'node:process';
import {parseJSON} from '../runtime/engine/src/index.mjs';
import {boundary,modelOf,parseNative,requireValue} from './session.mjs';
import {summaryOf} from './view.mjs';
import {checkLocal as local,inDirectory} from './paths.mjs';
import {previewOf} from './preview.mjs';

export const maxState=20*1024*1024;
const sha=value=>createHash('sha256').update(value).digest('hex');
const pretty=value=>JSON.stringify(value,null,2)+'\n';
const names=['state.json','review.html','receipt.json'];
let consumed=false;

export async function readText(path,limit=1000000) {
  let input;
  if (path==='-') {
    requireValue(!consumed,'stdin','一次调用只能读取一份 stdin。');
    consumed=true;
    input=stdin;
  } else {
    local(path);
    const item=await lstat(path);
    requireValue(item.isFile()&&!item.isSymbolicLink(),'file_type','需要直接指定本地普通文件，不接受目录、设备或文件链接。');
    requireValue(item.size<=limit,'file_size','文件过大。');
    const fd=await open(path,flags.O_RDONLY|(flags.O_NOFOLLOW??0)|(flags.O_NONBLOCK??0));
    try {
      const check=await fd.stat();
      requireValue(check.isFile()&&item.ino===check.ino&&item.dev===check.dev,'file_changed','文件已更换。','/',3);
      input=fd.createReadStream({autoClose:true});
    } catch(e) {await fd.close();throw e;}
  }
  const chunks=[];
  let size=0;
  for await (const chunk of input) {
    size+=chunk.length;
    requireValue(size<=limit,'file_size','超过字节限制 '+limit);
    chunks.push(chunk);
  }
  try {return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks));}
  catch {requireValue(false,'utf8','需要有效 UTF-8 文本。');}
}
export async function rawMaterial(path) {
  return {title:path==='-'?'公开答复.md':basename(path),text:await readText(path)};
}
export function asJSON(text) {
  return parseJSON(text.replace(/^\uFEFF/u,''));
}
export async function saveNew(path,data) {
  local(path);
  await writeFile(path,typeof data==='string'?data:pretty(data),{flag:'wx',mode:0o600});
}
export function paths(dir,id,without=[]) {
  const folder=resolve(dir);
  const link=pathToFileURL(join(folder,'review.html'));
  const query=new URLSearchParams();
  for (const key of without) query.append('without',key);
  if (id||without.length) link.hash=(id??'')+(without.length?'?'+query:'');
  return {directory:folder,state:join(folder,'state.json'),preview:join(folder,'review.html'),url:link.href};
}
function intact(ok,detail) {
  requireValue(ok,'integrity',detail,'/receipt',4);
}
function checkParent(parent,state,receipt) {
  const before=parent.ctx.book,after=state.version==='dag-studio/2'?state.book:state;
  intact(parent.receipt.seal===receipt.parent,'父版本回执不匹配。');
  intact(state.version===parent.state.version&&before.seed.bundleId===after.seed.bundleId&&
    before.events.length<after.events.length&&before.events.every((e,i)=>JSON.stringify(e)===JSON.stringify(after.events[i])),
    '父版与当前事件前缀不一致。');
  if (state.version==='dag-studio/2') intact(parent.state.layers.every((e,i)=>JSON.stringify(e)===JSON.stringify(state.layers[i])),
    '原工作区的批注或试撤层发生变化。');
}

export async function openCase(path,{parent}={}) {
  local(path);
  const info=await lstat(path);
  requireValue(info.isDirectory()&&!info.isSymbolicLink(),'case_type','指定案例目录，原生文件请先 import。');
  const dir=await realpath(path);
  let raw,html,record;
  try {
    raw=await readText(join(dir,names[0]),maxState);
    html=await readText(join(dir,names[1]),maxState*3);
    record=await readText(join(dir,names[2]),64000);
  } catch (e) {
    if (e.code==='ENOENT') intact(false,'交接不完整，缺少状态、预览或最终回执。');
    throw e;
  }
  const state=parseNative(raw);
  const receipt=asJSON(record);
  intact(receipt?.version==='dag-receipt/3','回执版本不符。');
  const {seal,...unsigned}=receipt;
  intact(sha(JSON.stringify(unsigned))===seal&&pretty(receipt)===record,'回执摘要或格式不符。');
  intact(receipt.stateHash===sha(raw)&&receipt.previewHash===sha(html),'状态或预览文件已变化。');
  const ctx=await modelOf(state);
  intact(ctx.digest===receipt.stateId&&ctx.index===receipt.index&&ctx.book.head===receipt.head,'当前版本与回执不一致。');
  intact(await previewOf(state,receipt.selected)===html,'预览与当前内核重建结果不一致。');
  if (parent) checkParent(await openCase(parent),state,receipt);
  return {dir,state,receipt,ctx};
}
async function unchanged(parent) {
  if (!parent) return;
  const checks=[parent.receipt.stateHash,parent.receipt.previewHash,sha(pretty(parent.receipt))];
  for (const [i,key] of names.entries()) {
    const value=await readText(join(parent.dir,key),maxState*3);
    requireValue(sha(value)===checks[i],'parent_changed','源案例已变化，请重新读取。','/parent',3);
  }
}

export async function writeCase(path,state,change,{parent,raw}={}) {
  local(path);
  const dir=resolve(path);
  const outputParent=await realpath(dirname(dir));
  requireValue(!parent||!inDirectory(parent.dir,outputParent),
    'nested_case','不能把新案例写入原案例目录。');
  const text=raw??pretty(state);
  requireValue(Buffer.byteLength(text)<=maxState,'file_size','状态过大。');
  const ctx=await modelOf(state);
  if (raw!==undefined) requireValue(JSON.stringify(parseNative(raw))===JSON.stringify(state),'state_mismatch','导入状态与原件不匹配。');
  const selected=change.id&&ctx.frame.doc.targets.includes(change.id)?change.id:(state.version==='dag-studio/2'?null:ctx.frame.doc.targets[0]);
  const html=await previewOf(state,selected);
  const unsigned={version:'dag-receipt/3',stateHash:sha(text),previewHash:sha(html),stateId:ctx.digest,
    head:ctx.book.head,index:ctx.index,selected,parent:parent?.receipt.seal??null,change};
  const receipt={...unsigned,seal:sha(JSON.stringify(unsigned))};
  if (parent) checkParent(parent,state,receipt);
  await unchanged(parent);
  await mkdir(dir,{mode:0o700});
  await saveNew(join(dir,names[0]),text);
  await saveNew(join(dir,names[1]),html);
  await unchanged(parent);
  await saveNew(join(dir,names[2]),receipt);
  return {version:'dag-created/3',...summaryOf(ctx),...paths(dir,selected),receipt:receipt.seal,change,
    firstTargets:ctx.frame.doc.targets.slice(0,8)};
}
export async function verify(path,parent) {
  const holder=await openCase(path,{parent});
  return {version:'dag-integrity/3',integrity:'pass',...summaryOf(holder.ctx),...boundary,
    receipt:holder.receipt.seal,parent:holder.receipt.parent?(parent?'matched':'not_checked'):'none',
    stateHash:holder.receipt.stateHash,previewHash:holder.receipt.previewHash};
}
