import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../src/index.mjs';
import * as native from '../runtime/engine/src/index.mjs';
import * as studio from '../runtime/ui/studioCore.mjs';
import * as flow from '../runtime/ui/flow.mjs';
import * as verdict from '../runtime/ui/verdict.mjs';

const quote='Entry is allowed only before sunset.';
const original=await api.create('Entry is restricted to before sunset. Entry can occur after sunset.',[quote]);
const attach=async(state,id,relation,extras={})=>api.extend(state,(await api.focus(state,id)).ticket,{ref:'s1',quote,relation,...extras});
function proposal(request,fields) {
  return {version:'dag-proposal/2',ticket:request.job.ticket,author:'fixture',edits:[],add:[],links:[],...fields};
}
async function workspace(book) {
  const {session,state}=await studio.materialize(book);
  const draft=flow.fromBundle(state.doc);
  const position={row:0,path:['q1'],detached:false,tab:'why',plain:false,pin:-1,top:0,side:0};
  session.versions.at(-1).notes=[{row:0,body:'需要核对适用范围',tag:'待补证'}];
  return studio.capture({screen:'read',draft,revision:false,position,session},book,null);
}

test('same evidence, distinct directions, no semantic certification',async()=>{
  const good=await attach(original,'q1','supports');
  const inverted=await attach(good.state,'q2','supports');
  const counter=await attach(good.state,'q2','contradicts');
  assert.equal(good.change.excerpt,counter.change.excerpt);
  assert.equal(counter.change.reused,true);
  assert.equal(inverted.change.reused,true);
  assert.equal(original.events.length,0);
  for (const [state,id,d] of [[original,'q2','P'],[good.state,'q1','S'],[inverted.state,'q2','S'],[counter.state,'q2','R']]) {
    const view=await api.focus(state,id);
    assert.equal(view.effective.direction,d);
    assert.equal(view.semanticReview,'not_assessed');
    assert.equal(view.truth,'not_checked');
    assert.ok(view.cautions.length);
    const row=(await api.list(state)).items.find(n=>n.id===id);
    assert.deepEqual(row.effective,view.effective);
  }
  const off=await api.focus(counter.state,'q2',{without:['s1'],depth:0});
  assert.equal(off.effective.direction,'U');
  assert.equal(off.original.direction,'R');
  assert.equal(off.sideSummary.inactiveCounters,1);
  assert.equal(off.sideSummary.activeCounters,0);
  assert.equal(off.ticket,null);
  assert.ok(!JSON.stringify(off).includes(quote));
  assert.equal((await api.focus(counter.state,'q2')).sideSummary.activeCounters,1);
  await assert.rejects(attach(good.state,'q1','contradicts'),{code:'counter_as_support'});
});

test('positive combinations agree with R2 for every withdrawal, including depth zero',async()=>{
  const seed=await api.create('有库存。',['库 A 有货。','库 B 有货。']);
  const one=await attach(seed,'q1','supports',{quote:'库 A 有货。'});
  const extras={ref:'s2',quote:'库 B 有货。'};
  await assert.rejects(attach(one.state,'q1','supports',extras),{code:'join'});
  for(const join of ['all','any']) {
    const two=await attach(one.state,'q1','supports',{...extras,join});
    assert.deepEqual(two.change.eventTypes,['recheck','proposal']);
    assert.deepEqual(two.state.events.slice(0,1),one.state.events);
    for(const removed of [[],['s1'],['s2'],['s1','s2']]) {
      const ctx=await api.modelOf(two.state,{without:removed});
      const expected=verdict.stateOf(ctx.model,ctx.sim,'q1');
      const seen=await api.focus(two.state,'q1',{depth:0,without:removed});
      const q=join==='any'?removed.length===2:removed.length>0;
      assert.equal(seen.effective.direction,q?'U':'S');
      assert.equal(seen.original.direction,'S');
      assert.deepEqual(seen.effective.activePremises,expected.activePremises);
      assert.equal(seen.truncated,true);
      assert.equal(seen.nodes.length,1);
      assert.equal(seen.edges.length,0);
      if (removed.length) assert.equal(seen.ticket,null);
    }
  }
});

test('supports, qualifying and opposing sources can coexist, without dropping prior proof',async()=>{
  const b=await api.create('通过。',['测试通过。','复测失败。','同一批次。']);
  const first=await attach(b,'q1','supports',{quote:'测试通过。'});
  const second=await attach(first.state,'q1','contradicts',{ref:'s2',quote:'复测失败。'});
  const third=await attach(second.state,'q1','qualifies',{ref:'s3',quote:'同一批次。'});
  for (const [without,d] of [[[],'C'],[['s1'],'R'],[['s2'],'S'],[['s1','s2'],'U']]) {
    const v=await api.focus(third.state,'q1',{without});
    assert.equal(v.effective.direction,d);
    assert.equal(v.sideSummary.activeCounters,without.includes('s2')?0:1);
  }
  assert.equal((await api.focus(third.state,'q1')).sideSummary.total,2);
  assert.equal((await api.focus(second.state,'q1')).sideSummary.total,1);
  const reopened=await api.reopen(third.state,(await api.focus(third.state,'q1')).ticket,'核对批次');
  assert.equal((await api.focus(reopened.state,'q1')).effective.direction,'R');
  assert.equal((await api.focus(reopened.state,'q1')).canRequest,true);
});

test('workspaces preserve per-version notes, positions, simulation and immutable prefix',async()=>{
  const work=await workspace(original);
  const old=structuredClone(work);
  const prior=await api.focus(work,'q1');
  const changed=structuredClone(work);
  changed.layers[0].notes[0].body='另一位校对者';
  await assert.rejects(api.extend(changed,prior.ticket,{ref:'s1',quote,relation:'supports'}),{code:'stale_ticket'});
  const next=await attach(work,'q1','supports');
  const after=await attach(next.state,'q2','contradicts');
  assert.deepEqual(work,old);
  const restored=await studio.recover(after.state);
  assert.deepEqual(after.state.layers[0],work.layers[0]);
  assert.deepEqual(after.state.layers[2].notes,work.layers[0].notes);
  assert.equal(restored.state.number,2);
  assert.deepEqual(after.state.position.path,['q2']);
  const previous=structuredClone(after.state);
  previous.index=1;
  assert.equal((await api.focus(previous,'q2')).stop,'historical');
  const layer=structuredClone(after.state);
  layer.layers[2].withdraw.sources=['s1'];
  const preview=await api.focus(layer,'q2');
  assert.equal(preview.effective.direction,'U');
  assert.equal(preview.ticket,null);
  assert.equal(preview.original.direction,'R');
  await assert.rejects(api.extend(layer,prior.ticket,{ref:'s1',quote,relation:'supports'}),{code:'read_only'});
  const h=await workspace(original);
  h.screen='handoff';h.job=(await native.prepare(original,['q1'])).job;
  assert.equal((await api.focus(h,'q1')).stop,'unfinished');
});

test('exact Unicode quote occurrence, repeated edge, old selection and no accidental shifts',async()=>{
  const b=await api.create('有第二处。',['\ufeff🪴aaa\r\n末段']);
  await assert.rejects(attach(b,'q1','supports',{quote:'aa'}),{code:'quote_ambiguous'});
  await assert.rejects(attach(b,'q1','supports',{quote:'aa',start:1}),{code:'quote_mismatch'});
  await assert.rejects(attach(b,'q1','supports',{quote:'aaa\r\n末段'}),{code:'cross_block'});
  const next=await attach(b,'q1','supports',{quote:'aa',start:4});
  assert.deepEqual(next.change.span,[4,6]);
  const anchor=(await api.focus(next.state,'q1')).nodes[1].anchors[0];
  assert.equal(anchor.quote,'aa');
  assert.equal(anchor.start,4);
  await assert.rejects(attach(next.state,'q1','supports',{quote:'aa',start:4,join:'any'}),{code:'repeated_edge'});
  await assert.rejects(api.extend(next.state,(await api.focus(b,'q1')).ticket,{}),{code:'stale_ticket'});
  await assert.rejects(api.focus(next.state,'q1',{without:['missing']}),{code:'unknown_withdrawal'});
});

test('explicit selection, retained history, exact scope and expanding an intermediate, no second graph',async()=>{
  const task=await api.request(original,'q1',['s1.1']);
  const response=proposal(task,{edits:[{id:'q1',needs:'detail'}],
    add:[{id:'detail',kind:'claim',text:'The rule has a time boundary.',cite:['s1.1']}]});
  const first=await api.submit(original,task,response);
  assert.deepEqual(first.state,await native.apply(original,task.job,response));
  assert.deepEqual((await api.focus(first.state,'q1')).next,['detail']);
  assert.deepEqual((await api.list(first.state,{all:true})).items.map(n=>n.id),['q1','q2','detail']);
  const noSource=await api.request(first.state,'detail');
  await assert.rejects(api.submit(first.state,noSource,proposal(noSource,{edits:[{id:'detail',stop:'rule',cite:['s1.1'],note:'时序规则'}]})),{code:'outside_window'});
  const follow=await api.request(first.state,'detail',['s1.1']);
  const expanded=await api.submit(first.state,follow,proposal(follow,{edits:[{id:'detail',stop:'rule',cite:['s1.1'],note:'时序规则'}]}));
  assert.equal((await api.focus(expanded.state,'q1')).effective.direction,'S');
  assert.equal((await api.focus(expanded.state,'detail')).ticket,null);
  assert.equal((await api.focus(expanded.state,'q2')).effective.direction,'P');
  await assert.rejects(api.submit(first.state,task,response),{code:'stale_ticket'});
  await assert.rejects(api.submit(original,{...task,prompt:task.prompt+'!'},response),{code:'task_mismatch'});
  await assert.rejects(api.submit(original,task,{...response,edits:[{id:'q2',needs:'detail'}]}),{code:'edit_scope'});
  await assert.rejects(api.submit(original,task,{...response,ticket:'invalid'}),{code:'bad_ticket'});
});

test('new file plus proposal append two native events, retain UTF-8 and handle prior source events',async()=>{
  const seed=await api.create('待查。');
  const extra={title:'记录 二.txt',text:'\ufeffA\r\nB'};
  const b=await native.revise(seed,'s8',{title:'旧记录',text:'未用'});
  const s=await workspace(b);
  const next=await api.extend(s,(await api.focus(s,'q1')).ticket,{file:extra,quote:'B',relation:'supports'});
  assert.equal(next.change.source,'s9');
  assert.deepEqual(next.change.eventTypes,['source','proposal']);
  assert.equal(next.state.layers.length,4);
  assert.equal(next.state.draft.parts.at(-1).text,extra.text);
  assert.equal((await studio.recover(next.state)).state.statuses[0].coverage,'anchored');
});
