const $=(s,el=document)=>el.querySelector(s),$$=(s,el=document)=>[...el.querySelectorAll(s)];
const html=s=>String(s).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])).replaceAll('\r','&#13;');
const cut=(s,n=130)=>html(s.length>n?s.slice(0,n)+'…':s);
const attr=s=>html(s);
const action=(name,content,id='',cls='',extra='')=>`<button type="button" data-act="${name}" data-id="${attr(id)}" class="${cls}" ${extra}>${content}</button>`;
const iconBtn=(name,id,label,val='')=>action(name,ic(id,18),val,'square',`title="${attr(label)}" aria-label="${attr(label)}"`);
const small=matchMedia('(max-width: 860px)');
const dialog=$('#dialog'),pane=$('#aside'),article=$('#reading');
const [targetHash,queryHash='']=location.hash.slice(1).split('?');
const fragment=targetHash.split('/');
let en=fragment[0]==='en'||(fragment[0]!=='zh'&&(seed.lang==='en'||(seed.lang==='auto'&&!/^zh/i.test(navigator.language))));
let view,rootId,trail=[],plain=false,isSample=false,activeSource='',changed=false,busy=false,noticeTimer;
const t=(zh,us)=>en?us:zh;
const strings={
 path:['已关联依据','Evidence linked'],counter:['有反证','Counterevidence'],off:['已试撤','Withheld'],gap:['待补证','Evidence missing'],
 stale:['来源已变更','Source changed'],review:['须复核','Needs review'],conflict:['正反并存','Conflict'],
 conditional:['依赖条件','Conditional'],conditionalCounter:['反证有条件','Conditional challenge'],pending:['待核对','Unreviewed'],
 assumption:['假设','Assumption'],alternate:['仍有其他路径','Other path remains'],located:['有定位','Located'],
 claim:['主张','Claim'],step:['推导','Inference'],observation:['实测','Observation'],evidence:['摘录','Evidence'],
 definition:['定义','Definition'],formula:['公式','Formula'],given:['给定','Given'],rule:['规则','Rule'],axiom:['公理','Axiom'],
 contradicts:['反驳','Challenges'],qualifies:['限定','Qualifies'],feedback:['反馈','Feedback'],quotes:['引述','Quotes'],context:['背景','Context'],
 supports:['支持','Supports'],requires:['需要','Requires'],defines:['定义','Defines'],assumes:['假设','Assumes'],uses:['使用','Uses'],reports:['记录','Reports'],computes:['计算','Computes'],prerequisite:['先修','Prerequisite'],
 anchored:['有定位','Located'],open:['不足','Open'],answer:['答复','Answer'],source:['来源','Source'],generated:['生成记录','Generated']
};
const tr=k=>strings[k]?t(...strings[k]):html(k);
const tone=s=>['counter','conflict','conditionalCounter'].includes(s.label)?'bad':s.label==='off'?'off':['path','located'].includes(s.label)?'good':'warn';
const source=id=>view.m.doc.sources.find(s=>s.id===id);
const materials=()=>view.m.doc.sources.filter(s=>s.role==='source');
const targetIds=()=>view.m.doc.targets;
const current=()=>trail.at(-1);
const node=id=>view.m.table.get(id);
const signal=id=>lens.signal(view,id);
const disabled=()=>view.withdraw.nodes.length+view.withdraw.sources.length;
const group=id=>t('第 '+(targetIds().indexOf(id)+1)+' 句','Claim '+(targetIds().indexOf(id)+1));
const mask=(v,toggle)=>v.includes(toggle)?v.filter(x=>x!==toggle):[...v,toggle];
const liveRow=()=>lens.position(view,rootId);
const demoFile=()=>'examples/'+(cacheDemo()?'cache/':'')+demoPath()+'/work.json';
const exportName=()=>view.book?'review.studio.json':'review.desk.json';
const pickLang=()=>en?1:0;
function badge(s,compact=false){
  const bad=tone(s)==='bad';
  const text=compact&&bad&&s.label==='counter'?t(s.counts.active+' 条反证',s.counts.active+' '+(s.counts.active===1?'challenge':'challenges')):tr(s.label);
  return `<span class="badge ${tone(s)}">${ic(bad?'opposed':s.label==='off'?'deny':tone(s)==='good'?'link':'help',15)}${text}</span>`;
}
function bar(){
  document.documentElement.lang=en?'en':'zh-CN';
  $('#bar').innerHTML=`<div class="top"><div class="brand">${logo}DAG Anything</div>
   ${seed.library?action('examples',t('示例','Examples')+ic('down',14),'','examples'):''}
   <div class="topBtns">${action('lang',ic('globe',16)+t('EN','中文'),'','lang','aria-label="'+t('Switch to English','切换中文')+'"')}
    ${iconBtn('help','help',t('怎么用','How to use'))}<i class="divider"></i>
    ${action('open',ic('folder')+t('打开','Open'))}
    ${action('export',ic('download')+t('导出','Export'))}
    ${action('new',ic('plus',18)+t('新建','New'),'','primary',`title="${t('新建审读，也可直接粘贴答复','Start a review, or paste an answer directly')}"`)}</div></div>`;
}
function headline(){
  const title=cacheDemo()?t('加了缓存，每次请求都更快吗？','Did the cache speed up every request?'):isSample?t('投书之后，记录何时更新？','When does a returned book leave your account?'):view.m.doc.title;
  document.title=title+' · DAG Anything';
  $('#title').innerHTML=`<div class="kicker">${isSample?ic(cacheDemo()?'chart':'books')+exampleName(exampleKey)+t(' · 合成示例',' · Synthetic example'):ic('file')+t('本地审读','Local review')}
    <span class="count">·  ${targetIds().length} ${t('条主张',targetIds().length===1?'claim':'claims')}</span><span>·</span>
    ${action('sources',materials().length+' '+t('份来源',materials().length===1?'source':'sources')+ic('down',14),'','quiet')}
    ${seed.library?action('examples',t('示例','Examples')+ic('down',14),'','phoneExamples quiet'):''}
    </div><h1>${cut(title,168)}</h1>`;
  $('#nav').innerHTML=`<h2>${ic('chat',18)}${isSample?t('Agent 答复','Agent answer'):t('答复原文','Original answer')}</h2>
    <div>${targetIds().length>4?iconBtn('search','search',t('搜索主张','Find claim')):''}
    ${action('plain',ic(plain?'tree':'text',16)+(plain?t('逐句查看','Inspect claims'):t('纯文本','Plain text')),'','quiet')}${iconBtn('copyRaw','copy',t('复制原文','Copy answer'))}</div>`;
}
const rawText=()=>view.m.answer?.text??view.m.rows.map(r=>r.text).join('\n');
function rowText(id){
  const n=node(id),a=n.anchors.find(x=>x.source===view.m.answer?.id);
  return a?.quote??n.text;
}
function drawSentences(){
  const ids=targetIds();
  const file=$('#sentences');
  const scroll=file.scrollTop;
  if(plain)file.innerHTML=`<div class="plain" dir="auto">${html(rawText())}</div>`;
  else file.innerHTML=ids.map((id,i)=>{
    const s=signal(id);
    const matched=node(id).anchors.some(a=>a.source===view.m.answer?.id);
    return action('choose',`<span class="num">${String(i+1).padStart(2,'0')}</span>
      <span class="claim" dir="auto">${matched?'':'<small>'+t('解读项 · 无原句定位','Interpretation · no answer anchor')+'</small>'}${html(rowText(id))}</span>
      ${badge(s,true)}`,id,'row '+tone(s),`aria-pressed="${id===rootId}" tabindex="${id===rootId?0:-1}"`);
  }).join('');
  file.scrollTop=scroll;
  $('#lower').innerHTML=`<div class="legend">${ic('pointer',15)}${t('点一句，查看依据、假设和反驳。','Select a claim to inspect its evidence, assumptions and challenges.')}</div>
   <div id="excerpt"></div>`;
}
function referenced(){
  const n=node(current()),s=signal(n.id);
  const links=lens.unique([...s.original.usableCounters,...view.sim.rows.get(n.id).counterRefs,n.id]);
  const refs=[],seen=new Set();
  for(const id of new Set(links)){
    for(const item of desk.origins(view.m,id)){
      const a=item.anchor;
      if(source(a.source).role!=='source'||seen.has([a.source,a.start,a.end].join()))continue;
      seen.add([a.source,a.start,a.end].join());refs.push({...item,side:id!==n.id||trail.some((k,i)=>i>0&&view.sim.rows.get(trail[i-1]).counterRefs.includes(k))});
    }
  }
  return refs;
}
function chosenSource(){
  const refs=referenced();
  const id=activeSource||refs.find(r=>!view.withdraw.sources.includes(r.anchor.source))?.anchor.source||refs[0]?.anchor.source||materials()[0]?.id;
  return {s:source(id),ref:refs.find(r=>r.anchor.source===id)};
}
function rawWindow(s,a){
  const offset=a?.start??0,end=a?.end??0;
  const lines=s.text.split(/\r\n|\r|\n/);
  const line=s.text.slice(0,offset).split(/\r\n|\r|\n/).length-1;
  if(lines.length>1&&!lines.at(-1))lines.pop();
  const last=s.text.slice(0,end).split(/\r\n|\r|\n/).length-1;
  const start=Math.min(Math.max(0,line-2),Math.max(0,lines.length-5));
  return lines.slice(start,start+5).map((text,i)=>{
    const nr=start+i;
    let col=0;
    if(a&&nr===line)col=s.text.slice(0,offset).split(/[\r\n]/).at(-1).length;
    const from=Math.max(0,col-55);
    return `<div class="logline ${a&&nr>=line&&nr<=last?'emphasis':''}"><span>${nr+1}</span><code>${from?'…':''}${cut(text.slice(from),155)||' '}</code></div>`;
  }).join('');
}
function drawSource(){
  const el=$('#excerpt');
  if(cacheDemo()&&view.index===view.book.events.length&&!plain){
    el.innerHTML=timingPanel();
    return;
  }
  const {s,ref}=chosenSource();
  if(!s){
    el.innerHTML=`<div class="empty">${ic('file',22)}<span>${t('还没有外部材料。答复不能给自己作证。','No sources yet. An answer cannot corroborate itself.')}</span>${view.book? action('maintain',t('添加来源','Add a source'),'','sub'):''}</div>`;
    return;
  }
  const off=view.withdraw.sources.includes(s.id);
  const side=ref?.side;
  el.innerHTML=`<div class="sourceTitle"><h2>${ic('file',17)}${t('来源原文','Source text')}</h2>${action('sources',t('管理来源','Manage sources')+ic('right',14),'','quiet')}</div>
  <section class="log ${off?'held':side?'opposing':''}">
    <div class="logHead">${action('sources',ic('terminal',17)+cut(s.title,54)+ic('down',15),'','filename')}
    ${action('context',t('查看全文','Full source')+ic('arrowup',15),s.id,'viewFull')}</div>
    ${off?`<div class="hiddenText">${ic('deny')}${t('这份材料已停用。原文仍保留在本地。','Withheld. The original is still stored locally.')}</div>`:`<div class="logLines">${rawWindow(s,ref?.anchor)}</div>`}
    <div class="logFoot"><span>${off?t('已试撤','Withheld'):ref?side?t('反证定位','Counterevidence'):t('引文定位','Citation'):t('仅供查阅 · 未关联','For reference · unlinked')}</span>
    ${action('sourceToggle',ic(off?'reset':'deny',15)+(off?t('恢复这份来源','Restore source'):t('试撤这份来源','Withhold source')),s.id,'toggleSource')}</div>
  </section>`;
}
function edgeButton(k,rel,reason='',counter=false){
  const n=node(k),s=signal(k);
  const off=['off','stale'].includes(s.label),a=n.anchors.find(a=>source(a.source).role==='source');
  const label=['assumption','gap','definition'].includes(n.kind)&&!counter?tr(n.kind):rel?tr(rel):tr(n.kind);
  return action('dive',`<span class="edgeIcon">${ic(counter?'opposed':a?'file':'tree',17)}</span><span>
    <span class="tiny">${label}${a?' · '+cut(source(a.source).title,36):''}</span>
    <strong>${off?tr(s.label):cut(n.text,170)}</strong>
    ${reason&&!off?`<small>${cut(reason,160)}</small>`:''}</span>${ic('right',16)}`,k,'edge '+(off?'disabled':counter?'negative':['assumption','gap'].includes(n.kind)?'unsettled':''));
}
function paths(e){
  if(e.ref||e.blocked)return edgeButton(e.ref||e.target,e.blocked?'':e.rel,e.blocked?t('回路隔离，不能作为支持','Cycle excluded from support'):e.why);
  const nodes=e.all||e.any;
  const first=nodes.slice(0,5).map(paths).join('');
  const remaining=nodes.length>5?`<details><summary>${t('还有 ','Show ')}${nodes.length-5}${t(' 条',' more')}</summary>${nodes.slice(5).map(paths).join('')}</details>`:'';
  return `<div class="conditions"><small>${e.all?t('全部需要','All required'):t('任一条路径','Any one path')}</small>${first}${remaining}</div>`;
}

function why(n,s){
  const {active,withdrawn,stale,missing}=s.counts;
  const help={
    gap:withdrawn?t('反证已停用，原句仍然没有支持依据。','Withholding the challenge leaves the claim unsupported.'):t('目前没有足够的依据，结论待核对。','The available evidence is insufficient.'),
    counter:t('这条记录与原句相反。点开它，核对引用的位置和范围。','A record challenges this claim. Open it to check the quote and context.'),
    conflict:t('正向路径与反证同时存在，需要核对冲突。','Evidence points both ways. Review the conflicting records.'),
    pending:t('尚未建立依据关系。来源中的同文也需人工判断方向。','No links yet. Matching words alone do not establish support.'),
    conditional:t('这条推导仍依赖条件或未定位的解释。','This depends on a condition or an unanchored interpretation.'),
    off:t('已从本次判断中排除，仍可恢复。','Excluded for this simulation. You can restore it.'),
    stale:t('材料发生变化。旧引文不能沿用，请重新定位并核对方向。','A source changed. Recheck the quote and its direction before using it.'),
    alternate:t('一条路径已停用，仍有备选路径。','A route was withheld. An alternative remains.'),
    review:t('有需要复核的关系。请检查范围和否定词。','Review the relationships, scope and negation.'),
    path:t('从下方前提可以追溯到材料。是否成立还需判断。','There is a path to a source. Check whether it warrants the claim.'),
    located:t('可核对原文位置。','The location can be checked against the original.')
  };
  const hold=s.sourceCheck||s.affected||s.label==='off';
  const note=!hold&&n.note&&n.note!=='待分解'&&n.note!=='待拆解'?n.note:null;
  const message=note||help[s.label]||t('请核对本项适用条件。','Check the conditions for this item.');
  const aCount=active+withdrawn+stale+missing;
  return `<section class="readingStatus ${tone(s)}" data-label="${s.label}" data-direction="${s.direction}">
      <div class="statusHead">${badge(s)}${aCount?`<span>${t('有效反证 ','Active ')}<b>${active}</b> · ${t('停用 ','Withheld ')}<b>${withdrawn}</b>${stale+missing?' · '+t('待核 ','Pending ')+(stale+missing):''}</span>`:''}</div>
      <p>${note?`<span class="interpret">${t('解读','Interpretation')}</span>`:''}${cut(message,500)}</p>
      ${s.label==='alternate'&&s.review?`<p class="guard">${t('关联项有争议，仍需核对。','A related claim is disputed. Review its scope.')}</p>`:''}
      ${s.reviewHint?`<p class="guard">${en?(/before/.test(s.reviewHint)?'Possible timing reversal: check before versus after. Direction unverified.':'Check wording, scope and polarity. Direction unverified.'):html(s.reviewHint)}</p>`:''}
    </section>`;
}
function panel(){
  const id=current(),n=node(id),s=signal(id),i=targetIds().indexOf(rootId);
  const parent=trail.at(-2),isRoot=trail.length===1;
  const opposed=view.m.graph.links.some(l=>l.rel==='contradicts'&&l.from===id&&l.to===parent);
  const evidence=n.anchors.map((a,j)=>({a,j})).filter(({a})=>source(a.source).role!=='answer');
  const hidden=s.label==='off'||s.label==='stale';
  const active=disabled();
  const other=(view.sim.incidents.get(id)||[]).filter(l=>!(l.rel==='contradicts'&&l.to===id)&&![l.from,l.to].includes(parent));
  const counter=view.m.graph.links.filter(l=>l.to===id&&l.rel==='contradicts');
  const canEdit=lens.actionable(view,id);
  const chosen=chosenSource();
  const quick=chosen.s&&chosen.ref&&counter.length&&chosen.ref.side?chosen.s.id:null;
  const who=view.book?.events.slice(0,view.index).findLast(evt=>evt.reply?.edits?.some(it=>it.id===id)||evt.reply?.add?.some(it=>it.id===id))?.reply.author;
  const counterBlock=counter.map(link=>edgeButton(link.from,link.rel,'',true)).join('');
  const d=view.m.engineStatus?.get(id);
  const claimText=rowText(rootId);
  const owner=view.layers[view.index].notes.find(note=>note.row===liveRow());
  pane.innerHTML=`<div class="panelTop"><h2>${ic('tree',19)}${isRoot?t('查看依据','Evidence'):t('逐层追溯','Trace evidence')}</h2>
    <nav>${iconBtn('prev','left',t('上一句','Previous claim'))}<button data-act="search" class="indexBtn">${i+1} <span>/ ${targetIds().length}</span></button>${iconBtn('next','right',t('下一句','Next claim'))}</nav>
    ${iconBtn('return','back',t('返回原句','Back to claim'))}</div>
    <div id="scrollPane">
    ${isRoot?'':`<nav class="trail">${action('back',ic('left',14)+t('上一级','Back'),'','quiet')}
      ${action('path',group(rootId),0,'quiet')}${trail.length>3?'…':''}
      ${trail.slice(Math.max(1,trail.length-2)).map((k,j)=>ic('right',12)+action('path',tr(node(k).kind),Math.max(1,trail.length-2)+j,'quiet')).join('')}</nav>`}
    <blockquote class="statement ${tone(s)}" dir="auto">${isRoot?cut(claimText,460):hidden?tr(s.label):cut(n.text,460)}</blockquote>
    ${!isRoot?`<div class="role">${opposed?t('反证分支','Counterevidence'):tr(n.kind)} · ${html(id)}</div>`:''}
    ${why(n,s)}
    ${view.legacy?helpText(t('只读兼容视图没有原始待审队列，缺证项也可能尚未审阅。','Read-only projection. No original pending queue. A gap may still be unreviewed.')):''}
    ${d?.state==='stale'?helpText(t('旧摘录已停用。返回原句，用现行材料重新核对。','Retired excerpt. Return to the claim and inspect the current sources.')):''}
    ${s.sourceCheck?helpText(t('当前方向 ','Current direction ')+s.direction+' · '+t('来源已换版，未受影响的路径仍按现有材料计算。','After revision, remaining paths are evaluated separately.')):''}
    ${active?`<div class="simBanner">${t('正在试撤 ','Withholding ')}${active}${t(' 项',active===1?' item':' items')}${action('restore',ic('reset',15)+t('全部恢复','Restore all'),'','quiet')}</div>`:''}
    ${owner&&isRoot?`<p class="comment">${t('批注','Review note')} · ${cut(owner.body,400)}</p>`:''}
    ${counterBlock?`<section><h3>${t('反驳这句话的记录','Evidence against this claim')}</h3>${counterBlock}
      ${quick?action('sourceToggle',ic(view.withdraw.sources.includes(quick)?'reset':'deny',15)+(view.withdraw.sources.includes(quick)?t('恢复反证来源','Restore source'):t('试撤反证来源','Withhold source'))+' · '+html(quick),quick,'trial'):''}</section>`:''}
    ${evidence.length&&!hidden?`<section><h3>${t('逐字引用','Exact quotes')}</h3>${evidence.slice(0,20).map(({a,j})=>action('quote',`<span><span class="tiny">${cut(source(a.source).title,48)} · [${a.start}, ${a.end})</span><span class="quoteText">${cut(a.quote,240)}</span></span>${ic('arrowup',16)}`,j,'quoteBtn')).join('')}</section>`:''}
    ${n.needs?`<section><h3>${t('依赖哪些前提','What it depends on')}</h3>${paths(n.needs)}</section>`:''}
    ${d?.state==='cycle'||view.m.graph.cycles.some(c=>c.members.includes(id))?`<p class="warning">${t('循环引用已隔离，不能增加支持。','Circular references are excluded from support.')}</p>`:''}
    ${s.sourceCheck&&view.book?action('stale',t('查看旧引文候选','Review former quotations'),'','trial'):''}
    ${!isSample&&canEdit&&d?.state!=='stale'?`<div class="make">${view.m.queue.includes(id)?action('task',ic('tree',15)+t('生成局部任务','Scoped request'),id,'sub'):action('reopen',ic('reset',15)+t('退回重审','Reopen'),id,'quiet')}${action('judge',ic('edit',15)+(view.m.queue.includes(id)?t('关联证据或标记缺口','Link evidence or record a gap'):t('补一条证据','Add evidence')),id,'quiet')}</div>`:''}
    ${other.length?`<section><h3>${t('旁注与限定','Other relationships')}</h3>${other.map(l=>edgeButton(l.from===id?l.to:l.from,l.rel,l.note)).join('')}</section>`:''}
    ${nextQuestion()}
    ${isSample&&canEdit&&d?.state!=='stale'?`<details class="sampleActions"><summary>${ic('edit',14)}${t('编辑判断','Edit review')}${ic('down',13)}</summary>
      <div class="make">${view.m.queue.includes(id)?action('task',ic('tree',15)+t('生成局部任务','Scoped request'),id,'sub'):action('reopen',ic('reset',15)+t('退回重审','Reopen'),id,'quiet')}${action('judge',ic('edit',15)+t('补一条证据','Add evidence'),id,'quiet')}</div></details>`:''}
    <div class="nodeTools">${action('nodeToggle',ic(view.withdraw.nodes.includes(id)?'reset':'deny',15)+(view.withdraw.nodes.includes(id)?t('恢复此项','Restore item'):t('试撤此项','Withhold item')),id,'quiet')}
    ${action('sources',ic('layers',16)+t('所有来源','All sources'),'','quiet')}
    ${action('inspect',ic('code')+t('局部记录','Local view'),'','quiet')}</div></div>
    <div class="notice">${ic('info',16)}<span>${who?(who==='manual'?t('手动标注','Manually linked'):who==='fixture'?t('示例提案','Example links'):html(who))+' · ':''}${t('引文位置已校验。判断方向和事实仍需核实。','Quote locations checked. Verify the interpretation and facts.')}</span></div>`;
  $('[data-act=prev]',pane).disabled=i<=0;$('[data-act=next]',pane).disabled=i===targetIds().length-1;
  $('#live').textContent=group(rootId)+' · '+tr(s.label);
}
function footer(){
  $('#foot').innerHTML=`<div>${ic('lock',15)}${t('本地运行','Offline')} · ${t('无自动上传','No uploads')}</div>
    ${action('help',ic('help',15)+t('使用帮助','Help'),'','quiet')}
    ${!isSample&&seed.samples?action('demo',t('回到示例','Example'),'','quiet'):''}
    ${action('history',ic('reset',15)+t('版本 ','Revision ')+view.index+' / '+(view.layers.length-1),'','quiet')}
    ${action('inspect',ic('terminal',15)+'CLI · '+html(current()),'','quiet')}`;
}
function refresh(full=true){
  document.body.classList.toggle('english',en);
  document.body.classList.toggle('cache',cacheDemo());
  $('#reading').setAttribute('aria-label',t('待审答复','Answer to review'));
  if(full){bar();headline();drawSentences();}
  drawSource();panel();footer();
  if(!plain){
    const file=$('#sentences'),item=$('.row[aria-pressed=true]');
    if(item&&file.scrollHeight>file.clientHeight){
      const r=item.getBoundingClientRect(),f=file.getBoundingClientRect();
      if(r.top<f.top||r.bottom>f.bottom)file.scrollTop+=r.top-f.top-30;
    }
  }
}
function choose(id,focus=false){
  const found=targetIds().includes(id);
  rootId=found?id:targetIds()[0];trail=[rootId];activeSource='';
  refresh();
  if(focus&&!plain)$('.row[aria-pressed=true]').focus({preventScroll:true});
}
function install(next,id,sample=false){
  view=next;isSample=sample;plain=false;changed=false;
  const path=next.position?.path||[],base=id||path[0];
  choose(base);
  if(!id&&path.length>1&&path[0]===rootId){trail=[...path];refresh(false);}
  if(dialog.open)dialog.close();
  window.scrollTo(0,0);
}
function toast(s){
  const el=$('#toast');el.textContent=s;el.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.hidden=true,2000);
}
