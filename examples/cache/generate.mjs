import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {existsSync,realpathSync} from 'node:fs';
import {create,request,submit} from '../../src/index.mjs';
import {measure} from '../../ui/replay.mjs';

export async function cacheExample(lang){
  const t=(zh,en)=>lang==='en'?en:zh;
  const raw=async title=>({title,text:await readFile(new URL(lang+'/'+title,import.meta.url),'utf8')});
  const [answer,timings,method]=await Promise.all(['answer.txt','timings.txt','method.txt'].map(raw));
  let state=await create(answer,[timings,method]);
  const {rows,oldMedian,newMedian,drop}=measure(timings.text);
  const times=k=>rows.map(r=>r[k]).sort((a,b)=>a-b).join(', ');
  const percent=drop+'%';
  const diff=rows[4].after-rows[4].before;
  if(drop!==40||diff!==70)throw Error('Recheck the proposed wording after changing the input');
  async function propose(id,include,change,add,links=[]){
    const task=await request(state,id,include,lang);
    const response={version:'dag-proposal/2',author:'fixture',ticket:task.job.ticket,edits:[{id,...change}],add,links};
    state=(await submit(state,task,response)).state;
  }
  await propose('q1',['s1.2','s1.3','s1.4','s1.5','s1.6','s2.1','s2.2'],{
    needs:'decrease',note:t('中位数从 '+oldMedian+' ms 降到 '+newMedian+' ms。点击下面的算式核对取值。','The median went from '+oldMedian+' ms to '+newMedian+' ms. Open the calculation to check the two values.')
  },[
    {id:'decrease',kind:'step',text:`(${oldMedian} − ${newMedian}) / ${oldMedian} = ${percent}`,cite:['s2.2'],
      needs:{all:['middle',...rows.map(r=>'row'+r.id)]},
      note:t(`从小到大排列，缓存前为 ${times('before')}，缓存后为 ${times('after')}。各取第三个，单位为毫秒。`,
      `Sorted before: ${times('before')}. Sorted after: ${times('after')}. Take the third time in each list, in milliseconds.`)},
    {id:'middle',kind:'definition',text:method.text.split('\n')[0],cite:['s2.1']},
    ...rows.map((r,i)=>({id:'row'+r.id,kind:'observation',text:r.text,cite:['s1.'+(i+2)]}))
  ]);
  await propose('q2',['s1.6'],{
    stop:'gap',note:t(`请求 E 从 240 ms 增至 310 ms，慢了 ${diff} ms。中位数下降，仍可能有个别请求变慢。`,
    `Request E took ${diff} ms longer, rising from 240 to 310 ms. A lower median can hide a slower request.`)
  },[],[{from:'rowE',to:'q2',rel:'contradicts',note:t('只要有一个请求变慢，“每个”就不成立。','One slower request challenges the word “every”.')}]);
  await propose('q3',['s2.3'],{
    needs:{all:['pricing','bill']},note:t('把响应时间的降幅直接用在账单上，需要额外的计费假设和用量记录。','To carry the same percentage over to the bill, we need a pricing assumption and usage records.')
  },[
    {id:'pricing',kind:'assumption',text:t('假设费用与响应时间中位数成正比。','Assume the bill scales directly with median latency.'),note:t('这是推断需要的条件，材料没有给出这种计价规则。','This is an inferred condition. The supplied material gives no such pricing rule.')},
    {id:'bill',kind:'gap',text:t('缺少计费单价和前后两次的实际用量。','The rates and billed usage before and after are missing.'),note:t('实验只记录了请求响应时间。','The replay recorded elapsed time only.'),cite:['s2.3']}
  ]);
  return state;
}

if(import.meta.main??(!!process.argv[1]&&process.argv[1]!=='-'&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))){
  for(const lang of ['en','zh'])await writeFile(new URL(lang+'/work.json',import.meta.url),JSON.stringify(await cacheExample(lang),null,2)+'\n');
}
