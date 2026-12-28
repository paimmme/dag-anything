let taskContext=null,proposed=null,oldMatches=[];
async function requestDialog(id){
  lens.requireInput(view.m.queue.includes(id)&&lens.editable(view),'scope','Choose a pending item.');
  const {state}=matchingInput();
  const selection=await bridge.focus(state,id);
  lens.requireInput(selection.canRequest,'scope','Choose a live pending item.');
  taskContext={id,state,include:new Set(),ticket:selection.ticket};
  box(t('选择交给助手的内容','Choose what the assistant receives'),
    `<blockquote class="quoted">${html(id)} · ${html(node(id).text)}</blockquote>
    <p class="hint">${t('只带这一个焦点和你勾选的完整片段。默认不附任何来源。勾选前检查整段，候选不等于证据。','Only this item and the entire passages you select. No sources are included by default. Inspect the full passages before choosing.')}</p>
    <div class="inputStack">${field(t('在来源中查找','Find in sources'),'<input id="taskQuery" type="search" maxlength="600">')}
    <div id="passages"></div><div id="authorized"></div>
    ${end(action('close',t('取消','Cancel'),'','quiet'),go('previewTask',t('检查实际请求','Preview exact request')))}</div>`);
  fillScope();
}
function fillScope(){
  const value=$('#taskQuery').value;
  const res=lens.lookup(view.m.catalog,value,{limit:40});
  $('#passages').innerHTML=res.items.map(({part:p})=>`<label class="choice"><input type="checkbox" data-include="${p.id}" ${taskContext.include.has(p.id)?'checked':''}><span><small>${p.id} · ${cut(source(p.source).title,45)}</small>${html(p.text)}</span></label>`).join('')||helpText(t('没有匹配片段。','No matching passages.'));
  if(res.total>40)$('#passages').insertAdjacentHTML('beforeend',helpText(t('仅显示前 40 条，请缩小检索范围。','Showing 40 results. Narrow the search.')));
  showScope();
}
function showScope(){
  const ids=Array.from(taskContext.include);
  $('#authorized').textContent=t('将附加的片段　','Included passages · ')+(ids.length?ids.join(', '):t('无','None'));
}
async function previewTask(){
  const {state}=matchingInput();
  const record=await editing.request(state,taskContext.id,[...taskContext.include],en?'en':'zh',taskContext.ticket);
  taskContext.record=record;
  box(t('请求与返回','Request and response'),`<div class="inputStack">
    <p class="hint">${t('下框是实际提示。页面不会发送。交给可信助手前请检查原文。','This is the exact prompt. Check it before sharing. Nothing is sent automatically.')}</p>
    <textarea rows="6" id="prompt" aria-label="Prompt" readonly></textarea>
    ${end(action('saveTask',t('保存请求','Save request'),'','sub'),go('copyTask',t('复制提示','Copy prompt')))}
    ${helpText(t('若改用命令行 apply，请另存配套输入。它含完整材料和历史，只留本机，不要发给助手。','For CLI apply, save the matching input too. It contains full sources and history. Keep it local and do not send it to the assistant.'))}
    ${action('focusInput',t('另存本地配套输入','Save matching input locally'),'','sub')}
    ${field(t('粘贴助手返回的提案 JSON','Paste the proposal JSON'),'<textarea id="reply" rows="6"></textarea>')}
    ${end(action('close',t('返回','Back'),'','quiet'),go('previewReply',t('检查提案','Check proposal')))}</div>`);
  $('#prompt').value=record.prompt;
}
async function previewReply(){
  const {state}=matchingInput();
  const {record,id}=taskContext;
  const reply=$('#reply').value;
  lens.parse(reply.trim().replace(/^\x60{3}(?:json)?\s*\n([\s\S]+?)\n\s*\x60{3}$/i,'$1'));
  const update=await editing.submit(state,record,reply);
  const next=await lens.load(update.state);
  const summary=lens.signal(next,id);
  const last=next.book.events.at(-1).reply;
  const relevant=new Set([id,...last.add.map(n=>n.id)]);
  const seen=next.m.doc.nodes.filter(n=>relevant.has(n.id)).flatMap(n=>n.anchors.filter(a=>a.source!=='a').map(a=>({id:n.id,a})));
  const sources=new Map(next.m.doc.sources.map(s=>[s.id,s]));
  const text=seen.map(({id:k,a})=>{
    const doc=sources.get(a.source);
    const repeat=flow.positions(doc.text,a.quote,2).length>1;
    return `<div class="material"><strong>${html(k)} · ${a.source} [${a.start}, ${a.end})</strong>
      <p>${html(doc.text.slice(Math.max(0,a.start-60),a.start))}<mark>${html(a.quote)}</mark>${html(doc.text.slice(a.end,a.end+60))}</p>
      ${repeat?`<label class="choice"><input data-repeat type="checkbox">${t('已核对重复引句的这一个位置','I checked this occurrence of the repeated quote')}</label>`:''}</div>`;
  }).join('');
  proposed=update.state;
  box(t('确认关系与引文','Confirm links and quotations'),`<div class="inputStack">
    <blockquote class="quoted">${html(node(id).text)}</blockquote>${badge(summary)}
    ${helpText(t('结构已核对。方向和事实尚未核实。','Structure checked. Direction and truth are unverified.'))}
    ${summary.reviewHint?'<p class="warning">'+(en?'Check time, wording and scope.':html(summary.reviewHint))+'</p>':''}
    ${last.links.map(l=>'<p>'+html(l.from)+' '+tr(l.rel)+' → '+html(l.to)+'　'+html(l.note)+'</p>').join('')}
    <details><summary>${t('查看完整提案','Review full proposal')}</summary><pre>${html(JSON.stringify(last,null,2))}</pre></details>
    ${text}${end(action('editReply',t('返回修改','Edit proposal'),'','quiet'),go('adopt',t('采用到新版本','Apply to a new revision')))}</div>`);
  taskContext.reply=reply;
}
async function commitReply(){
  lens.requireInput(!$$('[data-repeat]:not(:checked)',dialog).length,'ambiguity',t('请先逐处核对重复引文。','Check each repeated quote first.'));
  const next=await lens.load(proposed);
  proposed=null;taskContext=null;enter(next);
}
async function reopenClaim(id){
  const {state}=matchingInput();
  const {ticket}=await bridge.focus(state,id);
  const reason=$('#reopenWhy').value.trim();
  lens.requireInput(reason,'reason',t('请填写重审理由。','Give a reason for reopening.'));
  const next=await editing.reopen(state,ticket,reason,!!$('#retireLinks')?.checked);
  enter(await lens.load(next.state));
}
function reopenDialog(id){
  box(t('退回重审','Reopen claim'),`<div class="inputStack"><blockquote class="quoted">${html(node(id).text)}</blockquote>
    ${helpText(t('旧的正向路径停用，保留版本记录。','Positive premises are retired. Earlier revisions remain available.'))}
    ${field(t('重审理由','Reason'),'<textarea id="reopenWhy" maxlength="300" rows="3"></textarea>')}
    ${view.sim.rows.get(id).counterRefs.length?`<label class="choice"><input type="checkbox" id="retireLinks">${t('反证也有误，一并撤销','Also retire incorrect counterevidence')}</label>`:''}
    ${end(go('commitReopen',t('退回这一步','Reopen'),id))}</div>`);
}
async function staleDialog(){
  oldMatches=await lens.stale(view);
  box(t('旧引文候选','Former quotations'),helpText(t('按原文查找。移位、重复、声明作废或重新出现均不会恢复关系。','Matches are candidates only. Repetition, moves or restoring the text cannot reactivate a link.'))+
    oldMatches.slice(0,60).map(({id,old,matches,partial},i)=>`<section class="material">
    <b>${html(id)} · ${old.source} · ${matches.length}${partial?'+':''} ${t('处候选','matches')}</b>
    <p>${cut(old.quote,165)}</p>${matches.map((m,j)=>action('openCandidate',m.source+' ['+m.start+', '+m.end+')',i+':'+j,'sub')).join('')}</section>`).join('')+
    (oldMatches.length>60?helpText(t('仅列前 60 项。','First 60 records shown.')):''));
}
function pickQuote(){
  const id=$('[name=part]:checked')?.value;
  const p=view.m.catalog.entries.find(x=>x.part.id===id)?.part;
  const box=$('#exactPick');
  if(!p){box.innerHTML='';return;}
  box.innerHTML=field(t('逐字短引，可缩短为连续原文','Exact quote · shorten to a contiguous substring'),'<textarea id="shortQuote" rows="3" maxlength="600"></textarea>')+'<div id="locations"></div>';
  $('#shortQuote').value=p.text;
  updateLocations();
}
function updateLocations(){
  const id=$('[name=part]:checked')?.value;
  const p=view.m.catalog.entries.find(x=>x.part.id===id)?.part;
  const q=$('#shortQuote').value;
  const doc=source(p.source);
  // The textarea uses LF. Preserve the original UTF-16 boundaries, including CRLF.
  const raw=[0];
  for(let i=0;i<doc.text.length;i++){
    if(doc.text[i]==='\r'&&doc.text[i+1]==='\n')i++;
    raw.push(i+1);
  }
  const pos=flow.positions(doc.text.replace(/\r\n?/gu,'\n'),q,101);
  const valid=pos.map(i=>({start:raw[i],end:raw[i+q.length]}))
    .filter(x=>x.start>=p.start&&x.end<=p.end);
  $('#locations').innerHTML=!valid.length||!q.trim()||pos.length>100?helpText(t('请改为本片段内更长的连续原文。','Choose a longer contiguous quote in this passage.')):
    valid.map(({start,end})=>`<label class="choice"><input type="radio" name="span" value="${start}" data-end="${end}" ${pos.length===1?'checked':''}>
    <span><small>${p.source} [${start}, ${end}) · ${pos.length>1?t('重复，请指定位置','Repeated · select occurrence'):t('唯一位置','Unique')}</small>
    ${html(doc.text.slice(Math.max(0,start-34),start))}<mark>${html(q)}</mark>${html(doc.text.slice(end,end+34))}</span></label>`).join('');
}
