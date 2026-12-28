import {array,limits,must,str,trimEndAt,exact} from './shared.mjs';

export function guardInputs(sources) {
  array(sources,'/sources',limits.sources,1);
  let total=0;
  const ids=new Set();
  for (const [i,s] of sources.entries()) {
    const path='/sources/'+i;
    must(s&&(i===0?s.id==='a'&&s.role==='answer':/^s[1-9]\d{0,5}$/.test(s.id)&&s.role==='source'),
      'role',path,'首篇为 a，其他材料为 s1、s2 等独立来源');
    must(!ids.has(s.id),'duplicate_source',path,s.id+' 已存在');
    ids.add(s.id);
    str(s.title,path+'/title',256);
    total+=str(s.text,path+'/text',limits.chars).length;
  }
  must(total<=limits.chars,'text_limit','/sources','原文总长度超过 '+limits.chars);
}

function lines(text) {
  return Array.from(text.matchAll(/[^\r\n]+/gu),m=>({start:m.index,end:m.index+m[0].length,text:m[0]}));
}

function sentenceParts(raw) {
  const pairs=[];
  let at=0,code=0;
  for (const m of raw.matchAll(/\x60+|[。！？!?]+[”’」）"']*|\.(?=\s|$)/gu)) {
    if (m[0][0]==='\x60') {
      if (code===0) code=m[0].length;
      else if (code===m[0].length) code=0;
      continue;
    }
    if (code||(/^\s*(?:[-*+>]\s*)?\d+\.$/u.test(raw.slice(at,m.index+m[0].length)))) continue;
    pairs.push([at,m.index+m[0].length]);
    at=m.index+m[0].length;
  }
  if (at<raw.length) pairs.push([at,raw.length]);
  return pairs;
}

export function splitSource(source) {
  const {text,id}=source, raw=lines(text), markdown=/\.(md|markdown|mdx)$/i.test(source.title);
  const parts=[];
  let section='',fence=null,buffer=null;
  function emit(start,end,type) {
    while (start<end) {
      const limit=Math.min(end,start+limits.excerpt);
      let cut=limit;
      if (limit<end) {
        const space=text.lastIndexOf(' ',limit);
        if (space>start+300) cut=space;
        if (/[\uD800-\uDBFF]/u.test(text[cut-1])) cut--;
      }
      const piece=text.slice(start,cut);
      const value=piece.trim();
      if (value) {
        const from=start+piece.length-piece.trimStart().length;
        parts.push({id:id+'.'+(parts.length+1),source:id,start:from,end:from+value.length,
          type,section,text:value});
        must(parts.length<=limits.blocks,'block_limit','/sources/'+id,'材料切分结果过多，请分段');
      }
      start=cut;
    }
  }
  function flush() {
    if (!buffer) return;
    const {start,end,type}=buffer;
    if (id==='a'&&['prose','list','quote'].includes(type)) {
      for (const [a,b] of sentenceParts(text.slice(start,end))) emit(start+a,start+b,type);
    } else emit(start,end,type);
    buffer=null;
  }
  for (const row of raw) {
    const content=row.text.trim();
    if (!content) { flush(); continue; }
    const marker=markdown&&content.match(/^(\x60{3,}|~{3,})(.*)$/u);
    if (marker||fence) {
      flush();
      if (!fence) fence=marker[1];
      else if (marker&&marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim()) fence=null;
      emit(row.start,row.end,'code');
      continue;
    }
    let type='prose';
    if (markdown) {
      if (/^#{1,6}\s/u.test(content)) type='heading';
      else if (/^([-*_]\s*){3,}$/u.test(content)||(/^[\s|:-]+$/u.test(content)&&content.includes('---'))) type='separator';
      else if (/^\[.+?\]:\s/u.test(content)) type='link';
      else if (/^(?:\d+[.)]|[-+*])\s/u.test(content)) type='list';
      else if (/^>/u.test(content)) type='quote';
      else if (content.includes('|')&&content.replaceAll('||','').includes('|')) type='table';
    }
    if (type==='heading') {
      flush();
      section=trimEndAt(content.replace(/^#+\s*/u,''),80);
    }
    const continuous=buffer&&type==='prose'&&buffer.type==='prose'&&markdown&&
      /^(?:\r\n|\n|\r)$/.test(text.slice(buffer.end,row.start))&&
      !/[。！？.!?]\s*$/u.test(text.slice(buffer.start,buffer.end))&&row.end-buffer.start<=limits.excerpt;
    if (continuous) buffer.end=row.end;
    else {
      flush();
      buffer={start:row.start,end:row.end,type};
    }
  }
  flush();
  return parts;
}
export function indexBundle(bundle) {
  const parts=bundle.sources.flatMap(splitSource);
  must(parts.length<=limits.blocks,'block_limit','/sources','分段过多，请缩小材料范围');
  const answer=parts.filter(p=>p.source==='a');
  const primary=answer.filter(p=>!['separator','heading','code','link'].includes(p.type));
  const targets=primary.length?primary:answer;
  array(targets,'/answer',limits.segments,1);
  return {parts,targets};
}

export function anchorAt(spec,window,path) {
  if (typeof spec==='string') spec={at:spec};
  exact(spec,path,['at'],['quote','occurrence']);
  const part=window.get(spec.at);
  must(part,'outside_window',path+'/at','引用不在本次可见材料中。请重新选择片段或标为 gap');
  const quote='quote'in spec?str(spec.quote,path+'/quote',limits.excerpt):part.text;
  const places=[];
  for (let at=part.text.indexOf(quote);at!==-1;at=part.text.indexOf(quote,at+1)) places.push(at);
  must(places.length,'quote_absent',path+'/quote','未逐字命中 '+spec.at+'，可直接引用整个片段');
  must(places.length===1||'occurrence'in spec,'ambiguous',path,'命中 '+places.length+' 处，请指定从 1 开始的 occurrence');
  const count='occurrence'in spec?spec.occurrence:1;
  must(Number.isSafeInteger(count)&&count>=1&&count<=places.length,'occurrence',path+'/occurrence','匹配序号无效');
  const start=part.start+places[count-1];
  return {source:part.source,quote,start,end:start+quote.length};
}
