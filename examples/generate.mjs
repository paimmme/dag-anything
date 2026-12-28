import {readFile,writeFile} from 'node:fs/promises';
import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {create,request,submit} from '../src/index.mjs';

export async function example(lang){
  const en=lang==='en';
  const raw=async name=>({title:name,text:await readFile(new URL(lang+'/'+name,import.meta.url),'utf8')});
  const [answer,desk,log]=await Promise.all(['answer.txt','desk.txt','log.txt'].map(raw));
  let data=await create(answer,[desk,log]);
  async function apply(id,blocks,edit,add=[],links=[]){
    const task=await request(data,id,blocks,lang);
    const reply={version:'dag-proposal/2',ticket:task.job.ticket,author:'fixture',edits:[{id,...edit}],add,links};
    data=(await submit(data,task,reply)).state;
  }
  await apply('q1',['s1.2','s2.2','s2.3'],{
    needs:{any:['policy',{all:['closed','returned']}]},
    note:en?'The policy describes the service. Together, the two log entries also show an after-hours return.':'说明确认服务可用。两条值班记录合用，也能定位一次闭馆后的还书。'
  },[
    {id:'policy',kind:'rule',text:desk.text.split('\n')[1],cite:['s1.2']},
    {id:'closed',kind:'observation',text:log.text.split('\n')[1],cite:['s2.2']},
    {id:'returned',kind:'observation',text:log.text.split('\n')[2],cite:['s2.3']}
  ]);
  await apply('q2',['s1.3'],{stop:'gap',note:en?'The box accepts a book now. Only the later staff scan updates the record.':'还书箱当场收书，但借阅状态要等次日扫码才更新。'},[
    {id:'scan',kind:'rule',text:desk.text.split('\n')[2],cite:['s1.3']}
  ],[{from:'scan',to:'q2',rel:'contradicts',note:en?'The two events occur at different times.':'投书与更新发生在不同时间。'}]);
  await apply('q3',[],{stop:'gap',note:en?'No before-and-after waiting times were supplied.':'没有改造前后同一时段的排队记录，无法核算减幅。'});
  return data;
}
if(import.meta.main??(!!process.argv[1]&&process.argv[1]!=='-'&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))){
  for(const lang of ['en','zh'])await writeFile(new URL(lang+'/work.json',import.meta.url),JSON.stringify(await example(lang),null,2)+'\n');
}
