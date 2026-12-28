function saveFile(filename,value,mime='application/json'){
  const bytes=typeof value==='string'?value:JSON.stringify(value,null,2)+'\n';
  const url=URL.createObjectURL(new Blob([bytes],{type:mime+';charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
async function copy(value){
  try{await navigator.clipboard.writeText(value);if(dialog.open)$('#dt').textContent=t('已复制','Copied');else toast(t('已复制','Copied'));}
  catch{
    box(t('手动复制','Copy manually'),'<textarea id="manual" rows="9" aria-label="Text" readonly></textarea>');$('#manual').value=value;$('#manual').select();
  }
}
function canSwitch(){
  return !changed||confirm(t('本页有未导出的更改。仍要切换吗？','There are unexported changes. Continue?'));
}
function error(e){
  const labels={
    format:t('需要 R2 工作文件或工作区，也可使用标准文档或会话。','Expected R2 work or studio data, a legacy document or a session.'),
    invalid_json:t('无法读取 JSON，未更换当前工作。','Invalid JSON. The existing review is unchanged.'),
    duplicate_key:t('文件有重复字段，未采用。','Duplicate JSON keys. File not opened.'),
    head_mismatch:t('工作记录变动，版本摘要未通过。','The work log does not match its saved head.'),
    hash_mismatch:t('来源指纹不符，未载入。','Source digest mismatch.'),
    quote_mismatch:t('引文与指向的原文不同。','The quote differs from the selected span.'),
    quote_absent:t('原文找不到这段引文。','Quote not found.'),
    input:t('请填写答复和已添加的来源，空来源可移除。','Enter the answer and all added sources. Remove empty sources.'),
    judge:t('请选择关系与所需原文，并填写判断理由。','Choose a direction, select a quote when needed, and explain the review.')
  };
  const fallback=en&&/[\u3400-\u9fff]/u.test(e.message)?'Check the task, source selection and version.':e.message;
  const msg=(labels[e.code]||fallback)+' ['+(e.code||'invalid')+']'+(e.path?' · '+e.path:'');
  if(!dialog.open)box(t('操作未完成','Could not complete'),helpText(t('当前工作保留。','Your current review is preserved.')));
  const el=$('.error',dialog);
  el.hidden=false;el.textContent=msg.slice(0,550);el.scrollIntoView({block:'nearest'});
}
async function accept(data,id=null,sample=false){
  const next=await lens.load(data);
  if(!canSwitch())return;
  install(next,id,sample);
}
let dropped=null;
async function fileData(f){
  lens.requireInput(f.size<=flow.limit,'file_size',t('文件超过 20 MiB。','File exceeds 20 MiB.'));
  return new TextDecoder('utf-8',{ignoreBOM:true,fatal:true}).decode(await f.arrayBuffer());
}
async function readFiles(files){
  if(!files.length)return;
  if(files.length===1&&/\.json$/i.test(files[0].name))return accept(lens.parse(await fileData(files[0])));
  lens.requireInput(files.length<=40&&files.every(f=>/\.(md|txt|markdown|csv|log)$/i.test(f.name)),'format',t('请选择工作区或纯文本。','Use a work file or plain text.'));
  lens.requireInput(files.reduce((a,f)=>a+f.size,0)<2*1024*1024,'file_size',t('请拆分大文件。','Split the input into smaller files.'));
  dropped=await Promise.all(files.map(async f=>({title:f.name,text:await fileData(f)})));
  if(dropped.length===1)return accept(await lens.start(dropped[0]));
  box(t('确认答复与来源','Check the answer and sources'),dropped.map(({title,text},i)=>`<div class="material"><h3>${i?t('来源','Source')+' '+i:t('答复','Answer')} · ${cut(title,64)}</h3><p>${cut(text)}</p></div>`).join('')+end(go('acceptFiles',t('创建','Create'))));
}
async function demo(){
  if(!canSwitch())return;
  install(await lens.load(demoPair()[pickLang()]),'q2',true);
}
function simulate(w,id){
  view=lens.simulate(view,w);
  view.layers[view.index].withdraw=view.withdraw;
  changed=true;activeSource=id||'';
  if(dialog.open)dialog.close();
  refresh();
}
function enter(next,target=rootId){
  view=next;changed=true;isSample=false;
  if(dialog.open)dialog.close();
  choose(target);
}
function revealPane(focus=false){
  if(small.matches)pane.scrollIntoView({block:'start'});
  if(focus)pane.focus({preventScroll:true});
}
function jump(index){
  trail.length=index+1;activeSource='';refresh(false);revealPane(true);
}
function goBack(){
  if(trail.length>1)return jump(trail.length-2);
  plain=false;choose(rootId,true);
  $('.row[aria-pressed=true]').scrollIntoView({block:'nearest'});
}
async function handle(a,id,el,e){
  switch(a){
    case 'help':return showHelp();
    case 'examples':return examplesDialog();
    case 'switchDemo':return switchExample(id);
    case 'practice':return switchExample(exampleKey,true);
    case 'chartRow':return chartContext(id);
    case 'follow':
      choose(id);
      if(id==='q1'&&node('decrease')&&view.index===view.book?.events.length){trail.push('decrease');refresh(false);}
      revealPane(e.detail===0);break;
    case 'demo':return demo();
    case 'close':return dialog.close();
    case 'lang':{
      en=!en;
      if(isSample){
        const sourceBook=demoPair()[pickLang()];
        const next=await lens.load(sourceBook,view.index);
        next.layers=structuredClone(view.layers);
        view=lens.simulate(next,view.withdraw);view.layers[view.index].withdraw=view.withdraw;
      }

      refresh();break;
    }
    case 'new':return startDialog();
    case 'moreInput':return addInput();
    case 'removeInput':el.closest('.materialInput').remove();break;
    case 'create':{
      const text=$('#inputAnswer').value;
      const src=$$('.materialInput').map(m=>({title:$('input',m).value,text:$('textarea',m).value}));
      lens.requireInput(text.trim()&&src.every(s=>s.title.trim()&&s.text.trim()),'input','');
      await accept(await lens.start({title:t('新答复.md','New answer.md'),text},src));
      if(!dialog.open)changed=true;break;
    }
    case 'open':return openDialog();
    case 'loadJSON':return accept(lens.parse($('#jsonInput').value));
    case 'acceptFiles':return accept(await lens.start(dropped[0],dropped.slice(1)));
    case 'export':return exportDialog();
    case 'task':return requestDialog(id);
    case 'previewTask':return previewTask();
    case 'copyTask':return copy(taskContext.record.prompt);
    case 'saveTask':return saveFile('request.json',taskContext.record);
    case 'previewReply':return previewReply();
    case 'editReply':await previewTask();$('#reply').value=taskContext.reply;return;
    case 'adopt':return commitReply();
    case 'reopen':return reopenDialog(id);
    case 'commitReopen':return reopenClaim(id);
    case 'stale':return staleDialog();
    case 'openCandidate':{
      const [i,j]=id.split(':').map(Number);
      const a=oldMatches[i].matches[j];return context(source(a.source),a);
    }
    case 'handoff':return saveFile('handoff.json',lens.handoff(view,rootId,current()));
    case 'book':return saveFile('work.json',view.book);
    case 'html':case 'json':{
      const data=snapshot();await lens.load(data);
      if(a==='html'){
        const bounded=lens.atRevision(view);
        if(bounded.position&&data.screen==='read')bounded.position=data.position;
        await lens.load(bounded);
        saveFile('review.html',offlineCopy(bounded),'text/html');
      }
      else saveFile(exportName(),data);
      dialog.close();if(a==='json')changed=false;toast(t('请在下载列表确认文件。','Check your downloads.'));break;
    }
    case 'local':return saveFile('focus-'+current()+'.json',await lens.focus(view,current()));
    case 'focusInput':return saveFile('focus-input.json',$('#prompt')?taskContext.state:matchingInput().state);
    case 'copyFocus':return copy(JSON.stringify(await lens.focus(view,current())));
    case 'copyCommand':return copy($('.command code').textContent);
    case 'copyRaw':return copy(rawText());
    case 'search':return searchClaims();
    case 'choose':{
      if(dialog.open)dialog.close();
      if(e.detail&&window.getSelection()?.toString()&&article.contains(window.getSelection()?.anchorNode))return;
      plain=false;choose(id,!small.matches&&e.detail===0);revealPane(e.detail===0);break;
    }
    case 'dive':
      if(trail.includes(id))return jump(trail.indexOf(id));
      trail.push(id);activeSource='';refresh(false);revealPane(true);break;
    case 'path':return jump(+id);
    case 'back':return goBack();
    case 'return':plain=false;choose(rootId,true);$('.row[aria-pressed=true]').scrollIntoView({block:'nearest'});break;
    case 'prev':case 'next':choose(targetIds()[targetIds().indexOf(rootId)+(a==='prev'?-1:1)]);revealPane(true);break;
    case 'plain':plain=!plain;refresh();break;
    case 'nodeToggle':return simulate({...view.withdraw,nodes:mask(view.withdraw.nodes,id)});
    case 'sourceToggle':return simulate({...view.withdraw,sources:mask(view.withdraw.sources,id)},id);
    case 'restore':return simulate(lens.empty());
    case 'quote':{
      const r=node(current()).anchors[+id];return context(source(r.source),r);
    }
    case 'context':return context(source(id),referenced().find(r=>r.anchor.source===id)?.anchor);
    case 'sources':return sourcesPanel();
    case 'maintain':return maintain(id);
    case 'replace':case 'retire':{
      lens.requireInput(lens.editable(view),'read_only','Restore first.');
      const file=a==='retire'?null:{title:$('#sourceName').value,text:$('#sourceText').value};
      let key=id;
      if(!id){
        const taken=new Set([...view.book.seed.sources,...view.book.events.filter(e=>e.type==='source')].map(s=>s.id));
        let i=1;while(taken.has('s'+i))i++;key='s'+i;
      }
      const book=await lens.revise(view.book,key,file);
      enter(await lens.applyChange(view,book));break;
    }
    case 'judge':return judge(id);
    case 'confirmNote':{
      const mode=$('#mode').value,reason=$('#reason').value.trim(),pid=$('[name=part]:checked')?.value;
      const block=view.m.catalog.entries.find(e=>e.part.id===pid)?.part;
      lens.requireInput(mode&&reason&&(mode==='unknown'||block),'judge','');
      const chosen=$('[name=span]:checked');
      lens.requireInput(mode==='unknown'||chosen,'quote',t('请选择连续引文的确切位置。','Select the precise occurrence.'));
      const start=Number(chosen?.value),end=Number(chosen?.dataset.end);
      const anchor=block&&chosen?{source:block.source,start,end,quote:source(block.source).text.slice(start,end)}:null;
      const join=mode==='support'&&$('#join')?$('#join').value:undefined;
      lens.requireInput(join!=='','join',t('请选择新旧依据如何组合。','Choose how the premises combine.'));
      const next=await lens.note(view,id,mode,anchor,reason,join);
      enter(next);break;
    }
    case 'inspect':return inspect();
    case 'history':return history();
    case 'version':{
      view=await lens.load(snapshot(),+id);dialog.close();choose(rootId);break;
    }
  }
}
async function transact(f){
  if(busy)return;
  busy=true;document.body.setAttribute('aria-busy','true');
  try{await f();}catch(e){error(e);}
  finally{busy=false;document.body.removeAttribute('aria-busy');}
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');
  if(el)transact(()=>handle(el.dataset.act,el.dataset.id,el,e));
});
document.addEventListener('change',e=>{
  if(e.target.dataset.file)transact(()=>readFiles(Array.from(e.target.files)));
  if(e.target.id==='mode')matchPicker();
  if(e.target.name==='part')pickQuote();
  if(e.target.dataset.include){
    const id=e.target.dataset.include;
    if(e.target.checked)taskContext.include.add(id);else taskContext.include.delete(id);
    showScope();
  }
});
document.addEventListener('input',e=>{
  if(e.target.id==='shortQuote')updateLocations();
  if(e.target.id==='taskQuery')fillScope();
  if(e.target.id==='q')filterMatches();
  if(e.target.id==='filter')filterRows();
});
document.addEventListener('paste',e=>{
  if(!view||busy||dialog.open||e.defaultPrevented||e.target.closest?.('textarea,input,select,[contenteditable]'))return;
  const raw=e.clipboardData?.getData('text/plain');
  if(!raw?.trim())return;
  e.preventDefault();
  if(raw.trimStart().startsWith('{')&&/"version"\s*:\s*"dag-/u.test(raw.slice(0,2048))){
    openDialog();$('#jsonInput').closest('details').open=true;
    $('#jsonInput').value=raw;$('#jsonInput').focus();return;
  }
  startDialog();$('#inputAnswer').value=raw;
});
document.addEventListener('keydown',e=>{
  if(dialog.open&&e.key==='Escape'&&!busy&&!e.isComposing){e.preventDefault();dialog.close();return;}
  if(dialog.open||!view||busy||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='/'){e.preventDefault();searchClaims();}
  if(e.key==='Escape')goBack();
  if(e.target.closest('.row')&&['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();
    const next=targetIds()[targetIds().indexOf(rootId)+(e.key==='ArrowDown'?1:-1)];
    if(next)choose(next,true);
  }
});
for(const event of ['dragover','drop'])document.addEventListener(event,e=>{
  if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
  e.preventDefault();
  if(event==='drop'&&(!dialog.open||$('#drop')))transact(()=>readFiles(Array.from(e.dataTransfer.files)));
});
window.addEventListener('beforeunload',e=>{if(changed){e.preventDefault();e.returnValue='';}});
transact(async()=>{
  const value=seed.samples?demoPair()[pickLang()]:seed.data;
  const next=await lens.load(value);
  const hashTarget=fragment.at(-1);
  const launch=next.m.doc.targets.includes(hashTarget)?hashTarget:seed.id;
  const without=new URLSearchParams(queryHash).getAll('without');
  if(!without.length)return install(next,launch,!!seed.samples);
  const w=structuredClone(next.withdraw);
  for(const k of without){
    const src=next.m.doc.sources.some(s=>s.role==='source'&&s.id===k),found=next.m.table.has(k);
    lens.requireInput(src!==found,'without',t('无法定位试撤项。','Unknown or ambiguous withdrawal.'));
    w[src?'sources':'nodes'].push(k);
  }
  install(lens.simulate(next,w),launch,!!seed.samples);
  view.layers[view.index].withdraw=view.withdraw;
});
