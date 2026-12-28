import {DagError,parseJSON} from '../core/protocol.mjs';

export const limits=Object.freeze({
  sources:40, chars:240000, blocks:18000, segments:1600, nodes:2400,
  versions:24, scope:6, depth:6, added:36, pins:24,
  evidence:12000, catalog:80, excerpt:600, message:64000,
  proposal:90000, history:8388608, links:1200
});
export const terminal=['definition','rule','axiom','formula','evidence','observation','assumption','gap'];
export const labels={claim:'主张',step:'推导',definition:'定义',rule:'规则',axiom:'公理',formula:'公式',
  evidence:'文献证据',observation:'实测记录',assumption:'假设',gap:'缺证'};
export const severity={open:'依据不足',anchored:'有路径',conditional:'有条件'};

export function must(ok,code,path,message) {
  if (!ok) throw new DagError(code,path,message);
}
export function exact(value,path,required,optional=[]) {
  must(value&&typeof value==='object'&&!Array.isArray(value),'object',path,'需要 JSON 对象');
  for (const k of required) must(Object.hasOwn(value,k),'missing',path+'/'+k,'缺少字段 '+k);
  for (const k of Object.keys(value)) must(required.includes(k)||optional.includes(k),'unexpected',path+'/'+k,'不接受字段 '+k);
}
export function array(value,path,max,min=0) {
  must(Array.isArray(value)&&value.length>=min&&value.length<=max,'length',path,'需要 '+min+' 到 '+max+' 项');
  return value;
}
export function str(value,path,max=1200) {
  must(typeof value==='string'&&value.trim()&&value.length<=max&&value.isWellFormed()&&!value.includes('\0'),
    'text',path,'需要有效非空文本，最长 '+max+' 个 UTF-16 单元');
  return value;
}
export function one(value,choices,path) {
  must(choices.includes(value),'choice',path,'仅接受 '+choices.join('、'));
}
export function bounded(value) {
  must(new TextEncoder().encode(JSON.stringify(value)).length<=limits.history,'file_size','/','超过 8 MiB，请缩小输入或分段处理');
  return value;
}
export async function hash(value) {
  const text=JSON.stringify(value,(_,v)=>{
    if (!v||typeof v!=='object'||Array.isArray(v)) return v;
    return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
  });
  const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export function decode(raw) {
  str(raw,'/response',limits.proposal);
  const t=raw.trim();
  const fence=t.match(/^~~~(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n~~~$/iu) ??
    t.match(/^\x60{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}$/iu);
  return parseJSON(fence?fence[1]:t);
}
export function describe(err) {
  return {code:err.code??'invalid',path:err.path??'/',message:err.message};
}
export function refs(expr) {
  if (!expr) return [];
  if (expr.ref) return [expr.ref];
  return (expr.all??expr.any).flatMap(refs);
}
export function pending(n) {
  return n.kind==='claim'&&!n.needs;
}
export function trimEndAt(text,length) {
  return text.slice(0,length).replace(/[\uD800-\uDBFF]$/u,'');
}
