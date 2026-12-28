import {readFileSync,existsSync,realpathSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {measure} from '../ui/replay.mjs';

const root=new URL('../',import.meta.url);
const escape=str=>str.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function figure(lang){
  const t=(zh,en)=>lang==='zh'?zh:en;
  const source=name=>readFileSync(new URL('examples/cache/'+lang+'/'+name,root),'utf8').trimEnd();
  const claims=source('answer.txt').split('\n');
  const {oldMedian,newMedian,drop,rows}=measure(source('timings.txt'));
  const last=rows.at(-1);
  const trace=[
    ['#076450','#e7f5ed',t('计算','Calculation'),`(${oldMedian} − ${newMedian}) / ${oldMedian} = ${drop}%`],
    ['#a13820','#fff0e9',t('反例','Counterexample'),`${t('请求','Request')} ${last.id}    ${last.before} ms → ${last.after} ms    (+${last.after-last.before} ms)`],
    ['#805311','#fff6e0',t('尚缺的依据','Missing evidence'),t('仅有耗时记录，没有计费单价和用量。','No rates or billed usage in the log.')]
  ];
  const labels=[t('Agent 的三句话','Agent answer'),t('追溯到的依据','What the records show')];
  const title=t('缓存实验中的三条主张与依据','Three claims from a synthetic cache replay');
  const desc=claims.map((c,i)=>c+' '+trace[i][2]+' — '+trace[i][3]).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="344" viewBox="0 0 1080 344" role="img" aria-labelledby="title desc">
  <title id="title">${title}</title><desc id="desc">${escape(desc)}</desc>
  <rect x="1" y="1" width="1078" height="342" rx="19" fill="#fbfcfb" stroke="#d9e4df" stroke-width="2"/>
  <g font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Arial,PingFang SC,Microsoft YaHei,sans-serif">
    <path d="M34 28h22v15H43l-7 5v-5h-2z M40 33h10m-10 5h6" stroke="#087260" stroke-width="2" stroke-linejoin="round" fill="none"/>
    <g fill="none" stroke="#087260" stroke-width="2"><path d="M587 37h8m0-7v14m0-14h6m-6 14h6"/><rect x="580" y="34" width="7" height="7" rx="1"/><rect x="601" y="26" width="7" height="7" rx="1"/><rect x="601" y="41" width="7" height="7" rx="1"/></g>
    <g fill="#243d39" font-size="20" font-weight="600"><text x="70" y="44">${labels[0]}</text><text x="621" y="44">${labels[1]}</text></g>
    ${trace.map(([ink,wash,label,detail],i)=>`<g transform="translate(0,${65+87*i})">
      <rect x="22" width="1036" height="80" rx="10" fill="${wash}"/>
      <g fill="${ink}" font-weight="600" font-size="17"><text x="40" y="46">0${i+1}</text><text x="580" y="29">${label}</text></g>
      <text x="83" y="48" font-size="23" font-weight="500" fill="#152e2a">${escape(claims[i])}</text>
      <path d="M496 40h45m-8-8 8 8-8 8" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="580" y="60" font-size="22" font-weight="500" fill="#152e2a">${escape(detail)}</text>
    </g>`).join('\n    ')}
  </g>
</svg>
`;
}
if(import.meta.main??(!!process.argv[1]&&process.argv[1]!=='-'&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))){
  for(const lang of ['zh','en'])writeFileSync(new URL('docs/figures/cache-'+lang+'.svg',root),figure(lang));
}
