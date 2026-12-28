const helpText=s=>`<p class="hint">${s}</p>`;
const field=(name,value)=>`<label>${name}${value}</label>`;
const end=(...items)=>`<div class="bottom">${items.join('')}</div>`;
const go=(name,text,id='')=>action(name,text+ic('arrow',16),id,'primary');
const fileInput=(name,text,accept,multiple=false)=>`<label class="fileBtn">${ic('folder',16)}${text}<input type="file" data-file="${name}" accept="${accept}" class="sr" ${multiple?'multiple':''}></label>`;
const errBox='<p class="error" role="alert" hidden></p>';
function box(title,content){
  dialog.innerHTML=`<div class="dialogTop"><h2 id="dt">${title}</h2>${iconBtn('close','close',t('关闭','Close'))}</div>${content}${errBox}`;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
function showHelp(){
  box(t('从一句话开始','Start with one claim'),`<div class="guide">
    <h3>${t('检查这条反证','Inspect a challenge')}</h3>
    <p>${t('点击标有反证的句子，核对引文的上下文。试撤来源后，观察哪些结论仍有依据。移除反证不能自动证明原句。','Open a challenge to inspect the original passage. Withhold its source and see which claims still have evidence. Removing a challenge does not prove the claim.')}</p>
    <h3>${t('带入自己的材料','Bring your own material')}</h3>
    <p>${t('在阅读页按 ⌘V 或 Ctrl+V，可预填新答复。确认前不会替换当前内容。','Paste with ⌘V or Ctrl+V to start a draft. The current review stays open until you confirm.')}</p>
    <p>${t('拖入工作文件直接阅读，或点新建，粘贴答复并添加来源。一次核对一条关系，保持答复原文不动。','Drop a work file to read it. Or create a review, paste the answer and add sources. Inspect one link at a time without rewriting the answer.')}</p>
    <h3>${t('交给助手','Send a scoped request')}</h3>
    <p>${t('先选待拆项，再勾选允许附带的来源片段。程序只生成请求。自行交给可信助手，带回 JSON 并核对引文方向。','Select a pending claim, choose the allowed passages and preview the request. Share it yourself, then bring back JSON and review the links.')}</p>
    <h3>${t('来源与使用范围','Materials and terms')}</h3>
    <p>${t('阅读器和内置的虚构示例按 MIT 许可提供。你添加的文字和来源保留各自的权利。','The reader and fictional examples use the MIT License. Material you add retains its own terms.')}</p>
    <details><summary>${t('查看 MIT 许可全文','Read the MIT License')}</summary>
      <pre lang="en">${html($('#project-license').content.textContent)}</pre></details>
    <h3>${t('把同一状态交出去','Pass on the same view')}</h3>
    <p>${t('导出 HTML 可离线点读。工作区含修订记录、原始材料和模拟试撤。交接前检查敏感内容。原始数据不会因为试撤而删除。','Export HTML for offline reading or a workspace for replay. Both can contain all past sources, including withheld text. Review sensitive content first.')}</p>
    <p>${t('方向是人或 Agent 的提案，自动校验只检查结构与引用。页面不联网、不自动调用模型。','Relationships are proposed by a person or an agent. Checks cover structure and quotes. This page sends nothing and invokes no model.')}</p>
    ${helpText(t('↑ ↓ 换句，/ 搜索，Esc 返回。','↑ ↓ change claim · / search · Esc back'))}</div>`);
}
function startDialog(){
  box(t('新建审读','New review'),`<div class="inputStack">
  ${field(t('待核对的答复','Answer to review'),`<textarea rows="6" id="inputAnswer" placeholder="${t('粘贴原文，每条主张可单独查看。','Paste an answer. Each claim can be inspected separately.')}"></textarea>`)}
  ${helpText(t('如需保留文件原始换行，可直接拖入一份答复文本。','Drop an answer file on the main reader to preserve original line endings.'))}
  <div id="additional"></div>
  ${action('moreInput',ic('plus')+t('添加一份来源','Add a source'),'','sub')}
  ${helpText(t('按 Markdown 分句，证据关系由你指定。没有来源时也可开始。','Parses pasted answers as Markdown. You choose the evidence. Sources are optional.'))}
  ${end(go('create',t('开始审读','Start review')))}</div>`);
  $('#inputAnswer').focus();
}
function addInput(){
  const i=$$('.materialInput').length+1;
  lens.requireInput(i<=39,'sources',t('最多 39 份来源','Up to 39 sources.'));
  const fieldset=document.createElement('div');fieldset.className='materialInput';
  fieldset.innerHTML=`<div class="inline"><input aria-label="${t('来源名','Source name')}" maxlength="256" type="text" value="source-${i}.txt">${iconBtn('removeInput','close',t('移除来源','Remove source'))}</div><textarea aria-label="${t('来源正文','Source text')}" rows="3"></textarea>`;
  $('#additional').append(fieldset);$('textarea',fieldset).focus();
}
function openDialog(){
  box(t('打开已有材料','Open a file'),`<div id="drop" class="drop">${ic('folder',30)}
    <b>${t('拖入工作文件或原始答复','Drop a work file or an answer')}</b>
    ${fileInput('open',t('选择文件','Choose file'),'.json,.md,.txt')}
  </div>
  ${helpText(t('支持 R2 工作文件与工作区，也能读旧版标准文档和会话。拖入多份文本时，第一份是答复，后续文件会在确认后作为来源。','Accepts R2 work and studio JSON, legacy documents and sessions. With multiple text files, confirm the first as the answer and the rest as sources.'))}
  <details><summary>${t('粘贴 JSON','Paste JSON')}</summary><textarea id="jsonInput" rows="6" aria-label="JSON"></textarea>${end(go('loadJSON',t('打开','Open')))}</details>`);
}
function exportDialog(){
  box(t('保存与交接','Save & share'),`<div class="stack">
   ${option('html',t('可直接打开的网页','Interactive HTML'),t('含截至本版的历史、原文和试撤。不会携带未来版本。','Includes history through this revision, source text and withdrawals. No later versions.'),'folder')}
   ${option('json',view.book?t('完整工作区','Full workspace'):t('第一轮会话','Legacy session'),t('保存所有版本（含后续版本）、批注与试撤。','All revisions including later ones, notes and simulation layers.'),'layers')}
   ${liveRow()>=0?option('handoff',t('本句交接 JSON','Claim handoff'),t('当前原句、依赖、反证和选中分支。可能包含停用引文。','Claim, dependencies, counterevidence and selected branch. May include withheld quotes.'),'note'):''}
   ${option('local',t('仅导出局部记录','Focused record'),t('选中项和一层前提，用于局部交接，不能重建全文。','One level of detail. This cannot reconstruct the full file.'),'tree')}
   ${view.book?option('book',t('原始工作文件','Raw work file'),t('含完整历史，不保留模拟试撤。','Full history, without simulated withdrawals.'),'file'):''}</div>
   ${helpText(t('完整报告包括已导入的来源和原文。试撤不会删除或脱敏。只交接当前项时，先检查局部记录。','Reports include source texts and the answer. Withholding is not redaction. Inspect a focused record before sharing it.'))}`);
}
function option(a,title,detailText,pic,id=''){
  return action(a,ic(pic,21)+`<span><b>${title}</b><small>${detailText}</small></span>`+ic('right',16),id,'option');
}
function sourcesPanel(){
  const items=materials();
  box(t('管理来源','Sources'),`<p class="hint">${t('切换后立即重算整张图。试撤只影响本次查看。','Withholding recalculates the full graph and keeps all files intact.')}</p>
    ${items.map(s=>`<section class="material"><h3>${ic('file')}${cut(s.title,80)}</h3>
    <p class="hash">${s.id} · SHA-256 ${s.sha256.slice(0,14)}…</p>
    <div class="inline">${action('context',t('查看原文','Original text'),s.id,'quiet')}
    ${action('sourceToggle',view.withdraw.sources.includes(s.id)?t('恢复','Restore'):t('试撤','Withhold'),s.id,'sub')}
    ${lens.editable(view)?action('maintain',t('更换','Replace'),s.id,'sub'):''}</div></section>`).join('')}
    ${!items.length?helpText(t('没有外部来源','No external sources.')):''}
    ${view.m.warnings?.some(x=>x.code==='stale')?action('stale',t('核查旧引文候选','Check suspended quotes'),'','sub'):''}
    ${end(disabled()?action('restore',t('恢复全部','Restore all'),'','sub'):'',lens.editable(view)?action('maintain',ic('plus')+t('添加来源','Add source'),'','primary'):'')}
    ${!lens.editable(view)?helpText(t('仅最新工作版可修订来源。请先恢复试撤。旧文档可查看与模拟。','To revise sources, use the latest work revision with no withdrawals. Legacy documents are read-only.')):''}`);
}
function context(s,a=null){
  const stopped=view.withdraw.sources.includes(s.id);
  const mark=a?html(s.text.slice(0,a.start))+'<mark>'+html(s.text.slice(a.start,a.end))+'</mark>'+html(s.text.slice(a.end)):html(s.text);
  box(t('来源原文','Source text'),`<div class="inline"><strong>${cut(s.title,100)}</strong><span class="mono">${s.id}</span></div>
   ${stopped?`<p class="warning">${t('已试撤 · 只查原文','Withheld · original for inspection only')}</p>`:''}
   <p class="hash">${a?`UTF-16 [${a.start}, ${a.end}) · `:''}SHA-256 ${s.sha256}</p>
   <div class="sourceText${cacheDemo()&&s.id==='s1'?' fixed':''}" dir="auto" tabindex="0">${mark}</div>
   ${end(action('sources',t('其他来源','Other sources'),'','quiet'),s.role==='source'?action('sourceToggle',stopped?t('恢复来源','Restore'):t('试撤这份来源','Withhold source'),s.id,'sub'):'',go('close',t('返回','Back')))}`);
  const target=$('.sourceText mark');if(target)target.scrollIntoView({block:'center'});
}
function matchingInput(){
  return view.book?lens.focusSpec(view,current()):{state:lens.save(view,rootId),without:[]};
}
async function inspect(id=current()){
  const v=await lens.focus(view,id);
  const {positive,counter,counts}=signal(id);
  const {state,without}=matchingInput();
  const bundled=isSample&&state===view.pristine;
  const file=bundled?demoFile():'review.local/focus-input.json';
  const flags=without.map(k=>' --without '+k).join('');
  const cmd='node cli.mjs show '+file+' '+id+flags;
  box(t('局部记录与命令行','Focused record & CLI'),`<section class="signalBox">${badge(signal(id))}<code>${html(id)}</code>
   <div class="measure">
    ${v.effective?`<span>${t('原方向 → 当前','Original → current')}</span><b>${v.original.direction} → ${v.effective.direction}</b>`:''}
    <span>${t('正向路径','Positive path')}</span><b>${tr(positive)}</b><span>${t('反证路径','Counter path')}</span><b>${tr(counter)}</b>
   <span>${t('有效反证 / 已试撤','Active / withheld counters')}</span><b>${counts.active} / ${counts.withdrawn}</b>
    ${v.stop?`<span>${t('只读原因','Read only')}</span><b>${html(v.stop)}</b>`:''}</div></section>
   ${view.book?`<h3>${t('在项目根目录复查','Check from the project root')}</h3>
   ${!bundled?helpText(t('配套文件包含完整材料和历史。仅在本地使用。下面的命令假设已将文件保存在项目内忽略的 review.local/ 目录。','Keep this full-history input local. The example assumes it is saved in the ignored review.local/ directory.'))+action('focusInput',ic('download',15)+'focus-input.json','','quiet'):''}
   <div class="command"><code>${html(cmd)}</code>${iconBtn('copyCommand','copy',t('复制命令','Copy command'))}</div>
   `:helpText(t('旧版为只读视图，没有可继续的事件文件。','Legacy view only. No replayable events.'))}
   ${helpText(t('只显示一层。路径状态取自完整图，结构通过不意味着命题为真。','One level shown. Status uses the full graph. Structural validity does not establish truth.'))}
   <details><summary>${t('查看同一份 JSON','Inspect the same JSON')} · ${v.version}</summary><pre id="focusData">${html(JSON.stringify(v,null,2))}</pre></details>
   ${end(action('local',ic('download')+t('下载局部记录','Save focused record'),'','sub'),action('copyFocus',ic('copy')+t('复制 JSON','Copy JSON'),'','primary'))}`);
}

function history(){
  box(t('版本与试撤','History & simulation'),`<div class="stack">${view.layers.map((l,i)=>{
    const type=view.book?.events[i-1]?.type;
    const label=!i?t('原始答复','Initial answer'):type==='source'?t('来源更改','Source revision'):type==='recheck'?t('退回重审','Reopened'):t('审读提案','Review proposal');
    return option('version',i+' · '+label+(i===view.index?t('　当前',' · current'):''),t('批注 ','Notes ')+l.notes.length+' · '+t('停用 ','Withheld ')+(l.withdraw.nodes.length+l.withdraw.sources.length),'reset',i);
  }).join('')}</div>${helpText(t('历史版本可回看。修改来源和记录判断需要回到最新工作版。','Inspect older revisions here. Return to the latest revision for changes.'))}`);
}
function maintain(id=''){
  const old=id?source(id):null;
  box(old?t('修订来源','Revise source'):t('添加来源','Add a source'),`<div class="inputStack">${field(t('名称','Name'),'<input id="sourceName" type="text" maxlength="256">')}
    ${field(t('原文','Original text'),'<textarea rows="8" id="sourceText"></textarea>')}
    ${helpText(old?t('改动后旧引文失效。即使同一句仍能找到，也需要重新确认。原始材料保存在历史里。','Changing the source invalidates its citations, even if the words recur. History retains the original.'):t('新增来源不会自动产生支持关系。','Adding a source creates no automatic support.'))}
    ${end(old?action('retire',t('从本版移除','Remove from this revision'),id,'danger'):'',go('replace',t('另存新版本','Save new revision'),id))}</div>`);
  $('#sourceName').value=old?.title||'source.txt';$('#sourceText').value=old?.text||'';
}
function judge(id){
  box(t('核对这句话','Review this claim'),`<blockquote class="quoted">${cut(node(id).text,400)}</blockquote>
    <div class="inputStack">${field(t('判断方向','Relationship'),`<select id="mode">
      <option value="">${t('请选择…','Choose…')}</option>
      <option value="counter">${t('反驳原句','Challenges the claim')}</option>
      <option value="support">${t('支持原句','Supports the claim')}</option>
      <option value="qualify">${t('限定适用范围','Qualifies the claim')}</option>
      ${view.m.queue.includes(id)&&!view.sim.rows.get(id).counterRefs.length?`<option value="unknown">${t('材料不足','Insufficient evidence')}</option>`:''}
    </select>`)}
    ${node(id).needs?`<div id="joinBox" hidden>${field(t('已有正向前提，怎样组合？','How should this combine with existing evidence?'),`<select id="join"><option value="">${t('请选择…','Choose…')}</option><option value="all">${t('必须同时成立','Both required')}</option><option value="any">${t('两条路径各自足够','Either sufficient')}</option></select>`)}</div>`:''}
    <section id="picker" hidden><div id="matches"></div></section>
    ${field(t('核对理由','Review rationale'),'<textarea id="reason" rows="2" maxlength="300"></textarea>')}
    ${end(action('close',t('取消','Cancel'),'','quiet'),go('confirmNote',t('另存新版本','Save new revision'),id))}</div>`);
}
function matchPicker(){
  const mode=$('#mode').value;
  const list=view.m.catalog.entries;
  if($('#joinBox'))$('#joinBox').hidden=mode!=='support';
  $('#picker').hidden=!mode||mode==='unknown';
  $('#matches').innerHTML=!list.length?helpText(t('先添加一份来源，或选择材料不足。','Add a source first or choose insufficient evidence.')):`
    ${field(t('查找一段原文','Find a passage'),'<input id="q" type="search">')}<div id="pick"></div><div id="exactPick"></div>`;
  if(list.length)filterMatches();
}
function filterMatches(){
  $('#exactPick').innerHTML='';
  const res=lens.lookup(view.m.catalog,$('#q').value,{limit:20});
  $('#pick').innerHTML=res.items.map(({part:p})=>`<label class="choice"><input type="radio" name="part" value="${attr(p.id)}"><span><small>${html(p.id)} · ${cut(source(p.source).title,56)}</small>${html(p.text)}</span></label>`).join('')||helpText(t('没有匹配项。','No matching passages.'));
  if(res.total>20)$('#pick').insertAdjacentHTML('beforeend',helpText(t('仅列前 20 项，请缩小搜索范围。','First 20 shown. Refine your query.')));
}
function searchClaims(){
  box(t('查找原句','Find a claim'),`<input id="filter" type="search" aria-label="${t('搜索','Search')}" placeholder="${t('输入关键词或编号','Claim ID or text')}"><div class="stack" id="finds"></div>`);
  filterRows();$('#filter').focus();
}
function filterRows(){
  const q=$('#filter').value.trim().toLowerCase();
  const result=targetIds().filter(id=>[id,rowText(id),node(id).text].some(s=>s.toLowerCase().includes(q)));
  $('#finds').innerHTML=helpText(t('匹配 ','Matches ')+result.length+(result.length>80?t(' · 仅列前 80 项',' · first 80 shown'):''))+
    result.slice(0,80).map(id=>option('choose',group(id)+' · '+html(id),cut(rowText(id),156),'right',id)).join('');
}
function snapshot(){
  const state=lens.save(view,rootId);
  if(state.position&&state.screen==='read')state.position.path=[...trail];
  return state;
}
function offlineCopy(data){
  const copy=document.documentElement.cloneNode(true);
  for(const s of ['#bar','#title','#nav','#sentences','#lower','#aside','#foot','#dialog','#toast','#live'])$(s,copy).replaceChildren();
  $('dialog',copy).removeAttribute('open');$('#toast',copy).hidden=true;
  $('#payload',copy).textContent=JSON.stringify({data,lang:en?'en':'zh',id:!view.book?rootId:null}).replaceAll('<','\\u003c');
  return '<!doctype html>\n'+copy.outerHTML;
}
