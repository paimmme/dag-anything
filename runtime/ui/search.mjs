import {splitSource} from '../engine/src/blocks.mjs';

function terms(text){
  const input=text.normalize('NFKC').toLowerCase();
  const tokens=input.match(/[a-z_][\w-]*|\d+(?:[.,]\d+)*%?/gu)??[];
  for(const m of input.matchAll(/(?=([\p{Script=Han}]{2}))/gu))tokens.push(m[1]);
  return tokens;
}
export function index(sources){
  const df=new Map();
  let total=0;
  const entries=sources.filter(s=>s.role==='source').flatMap(splitSource).map(part=>{
    const words=terms(part.text), tf=new Map();
    for(const word of words)tf.set(word,(tf.get(word)||0)+1);
    for(const word of tf.keys())df.set(word,(df.get(word)||0)+1);
    total+=words.length;
    return {part,tf,size:words.length};
  });
  return {entries,df,avg:total/Math.max(entries.length,1)||1};
}
export function lookup(catalog,query,{source='',limit=50,exact=false}={}){
  const {entries,df,avg}=catalog;
  const q=exact?query:query.trim().slice(0,600);
  const words=new Set(terms(q));
  const hits=[];
  for(const {part,tf,size} of entries){
    if(source&&part.source!==source)continue;
    const found=exact?part.text.indexOf(q):part.text.toLowerCase().indexOf(q.toLowerCase());
    if(exact&&found<0)continue;
    let score=found>=0&&q?1000:0;
    const matching=[];
    if(q&&!exact){
      for(const word of words){
        const f=tf.get(word);
        if(!f)continue;
        matching.push(word);
        score+=Math.log(1+(entries.length-df.get(word)+.5)/(df.get(word)+.5))*f*2.2/(f+1.2*(.25+.75*size/avg));
      }
    }
    if(q&&!score)continue;
    let start=found,term=q;
    if(found<0){
      term=matching.sort((a,b)=>b.length-a.length).find(w=>part.text.toLowerCase().includes(w))??'';
      start=part.text.toLowerCase().indexOf(term);
    }
    hits.push({part,start,end:start+term.length,score});
  }
  hits.sort((a,b)=>b.score-a.score);
  return {total:hits.length,items:hits.slice(0,limit)};
}
