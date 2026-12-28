export function measure(text){
  const rows=text.trimEnd().split(/\r?\n/).slice(1).map((line,i)=>{
    const found=line.match(/^([A-E])\s+(\d+) ms\s+→\s+(\d+) ms$/);
    if(!found||found[1]!=='ABCDE'[i])throw Error('Expected paired observations A–E');
    return {id:found[1],before:Number(found[2]),after:Number(found[3]),text:line};
  });
  if(rows.length!==5)throw Error('Expected five paired observations');
  const median=k=>rows.map(r=>r[k]).sort((a,b)=>a-b)[2];
  const oldMedian=median('before'),newMedian=median('after');
  return {rows,oldMedian,newMedian,drop:100*(oldMedian-newMedian)/oldMedian};
}
