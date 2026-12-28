let exampleKey=seed.library&&fragment.includes('library')?'library':'cache';
const demoPair=()=>exampleKey==='library'?seed.library:seed.samples;
const cacheDemo=()=>isSample&&exampleKey==='cache'&&!!seed.library;
const exampleName=key=>key==='library'?t('闭馆后还书','After-hours returns'):t('缓存实验','Cache replay');
const demoPath=()=>demoPair()?.[1].head===view.book?.head?'en':'zh';
function examplesDialog(){
  const deck=`<div class="stack">
    ${option('switchDemo',exampleName('cache'),t('复算中位数，找出变慢的请求，再检查关于费用的假设。','Recalculate the median, find the slower request and inspect a billing assumption.'),'chart','cache')}
    ${option('switchDemo',exampleName('library'),t('投书与扫码发生在不同时间。试撤一条依据，查看另一条路径。','A deposit and a scan happen at different times. Withhold a source to test the alternative path.'),'books','library')}
    ${option('practice',t('亲自核对 · '+exampleName(exampleKey),'Review it yourself · '+exampleName(exampleKey)),t('使用相同答复和材料，从未关联的状态开始。','Use the same answer and source files, starting with no links.'),'edit')}
    </div>`;
  box(t('选一个示例','Choose an example'),deck+helpText(t('两个示例均为虚构，可重复操作。','Both examples use fictional data and can be replayed.')));
}
async function switchExample(key,practice=false){
  const pair=key==='library'?seed.library:seed.samples;
  const data=pair[pickLang()];
  const fresh=practice?await lens.start(...inputsFor(data)):data;
  const next=await lens.load(fresh);
  if(!canSwitch())return;
  exampleKey=key;install(next,'q2',!practice);
  if(practice)toast(t('尚未关联证据。选一条主张，决定材料能说明什么。','No evidence linked. Choose a claim and review its sources.'));
}
function inputsFor(data){
  const [a,...rest]=data.seed.sources.map(({title,text})=>({title,text}));
  return [a,rest];
}
function chartContext(id){
  const record=node('row'+id)?.anchors.find(a=>a.source==='s1');
  if(record&&!view.withdraw.sources.includes('s1'))context(source('s1'),record);
}
function timingPanel(){
  const data=replay.measure(source('s1').text);
  const suppressed=view.withdraw.sources.includes('s1');
  const incomplete=data.rows.some(r=>view.withdraw.nodes.includes('row'+r.id))||view.withdraw.sources.includes('s2')||view.withdraw.nodes.includes('middle')||view.withdraw.nodes.includes('decrease');
  const ceiling=Math.ceil(Math.max(...data.rows.flatMap(r=>[r.before,r.after]))/50)*50;
  const head=`<div class="chartHead"><h2>${ic('chart',19)}${t('请求耗时','Request latency')} <span>ms</span></h2>
    ${action('context',ic('file',15)+'timings.txt'+ic('arrowup',14),'s1','quiet')}</div>`;
  if(suppressed)return head+`<div class="offChart">${ic('deny',21)}<strong>${t('本次试撤了耗时记录','Timing log withheld')}</strong>
    <p>${t('当前计算与反例都失去了依据。原始记录仍可查看。','The calculation and the counterexample both lost their source. You can still inspect the original.')}</p>
    ${action('restore',ic('reset',16)+t('全部恢复','Restore all'),'','sub')}</div>`;
  const highlight=current().startsWith('row')?current().slice(3):rootId==='q2'&&view.index>=2?'E':'';
  const rowHTML=data.rows.map(r=>{
    const delta=r.after-r.before,sign=delta>0?'+':'−';
    const k='row'+r.id;
    const withhold=view.withdraw.nodes.includes(k);
    const name=t('请求 '+r.id+'，缓存前 '+r.before+' 毫秒，缓存后 '+r.after+' 毫秒。查看原始记录。',
      'Request '+r.id+', before '+r.before+' ms, after '+r.after+' ms. Inspect the original record.');
    const bar=`<span class="track" aria-hidden="true"><span class="travel" style="left:${Math.min(r.before,r.after)*100/ceiling}%;width:${Math.abs(delta)*100/ceiling}%"><i></i><b></b></span></span>`;
    const label=withhold?t('停用','Off'):sign+Math.abs(delta);
    const content=`<strong>${r.id}</strong>${bar}<span>${r.before}</span><span>${r.after}</span><span class="delta">${label}</span>${ic('right',14)}`;
    return action('chartRow',content,r.id,'measureRow '+(delta>0?'slower':'faster')+(highlight===r.id?' lit':'')+(withhold?' excluded':''),`aria-label="${attr(name)}"`);
  }).join('');
  return head+`<section class="timings" aria-label="${t('可点开各行核对原始数据','Select a row to check its source')}">
    <div class="axis"><span>ID</span><div class="ticks"><span>0</span><span>${ceiling}</span></div>
    <span class="was">${t('缓存前','Before')}</span><span class="now">${t('缓存后','After')}</span><span>${t('变化','Change')}</span><i></i></div>
    ${rowHTML}
    ${incomplete?`<div class="incomplete">${t('试撤期间不显示完整样本的中位数对比。','Median comparison paused while inputs are withheld.')}</div>`:
        action('follow',`<span>${t('中位数','Median')}</span>
        <span>${data.oldMedian}</span><span>${data.newMedian}</span><span>−${data.drop}%</span>${ic('right',14)}`,'q1','medianLine')}
    </section>
    <div class="chartFoot"><span>${t('由原始记录计算 · 点击任一行查看原文','Calculated from the log · Select a row for its source')}</span>
       ${action('sources',t('管理来源','Sources')+ic('down',13),'','quiet')}</div>`;
}
function nextQuestion(){
  if(!cacheDemo()||view.index!==view.book.events.length||disabled()||trail.length!==1)return '';
  const [to,label]=rootId==='q2'?['q1',t('如何算出 40%？','How was 40% calculated?')]:
    rootId==='q1'?['q3',t('账单也会降 40% 吗？','Will the bill drop by 40%?')]:
    ['q2',t('哪个请求变慢了？','Which request got slower?')];
  return `<div class="follow">${action('follow',label+ic('arrow',16),to,'quiet')}</div>`;
}
