import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {cacheExample} from '../examples/cache/generate.mjs';
import {measure} from '../ui/replay.mjs';
import * as agent from '../src/index.mjs';
import * as lens from '../src/lens.mjs';
import {figure} from '../tools/figure.mjs';
import {render} from '../build.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const run=(...args)=>JSON.parse(execFileSync(process.execPath,[join(root,'cli.mjs'),...args],{cwd:root,encoding:'utf8'}));
const raw=f=>readFileSync(join(root,f),'utf8');
const seeds=JSON.parse(raw('index.html').match(/id="payload" type="application\/json">(.+?)<\/script>/s)[1]);
const dirs=['zh','en'];

for(const [i,lang] of dirs.entries()){
  const dir='examples/cache/'+lang;
  const file=dir+'/work.json';
  const state=lens.parse(raw(file));
  test(lang+' · replay source and example agree down to the selected quote',async()=>{
    assert.deepEqual(state,await cacheExample(lang));
    assert.equal(figure(lang),raw('docs/figures/cache-'+lang+'.svg'));
    assert.deepEqual(seeds.samples[i],state);
    assert.deepEqual(seeds.library[i],lens.parse(raw('examples/'+lang+'/work.json')));
    const records=raw(dir+'/timings.txt').trimEnd().split('\n').slice(1);
    const pairs=records.map(line=>line.match(/\d+/g).map(Number));
    const median=k=>pairs.map(row=>row[k]).toSorted((x,y)=>x-y)[2];
    assert.deepEqual([median(0),median(1)],[200,120]);
    assert.equal((1-median(1)/median(0))*100,40);
    assert.deepEqual(pairs.map(([x,y])=>y-x),[-45,-85,-80,-90,70]);
    const comp=measure(state.seed.sources[1].text);
    assert.equal(comp.drop,40);
    assert.deepEqual(comp.rows.map(x=>[x.before,x.after]),pairs);
    const model=await lens.load(state);
    assert.equal(model.m.table.get('pricing').kind,'assumption');
    assert.equal(model.m.table.get('bill').kind,'gap');
    assert.ok(model.m.table.get('q3').needs.all.length===2);
    assert.equal(model.m.table.get('rowE').anchors[0].quote,records.at(-1));
    assert.equal(model.m.graph.links.filter(l=>l.from==='rowE'&&l.to==='q2'&&l.rel==='contradicts').length,1);
    assert.ok(model.m.graph.projection.edges.some(e=>e.from==='decrease'&&e.to==='rowE'));
    assert.ok(!model.m.graph.projection.edges.some(e=>e.from==='q2'));
    const opening=await agent.focus(state,'q2');
    assert.equal(opening.truth,'not_checked');assert.equal(opening.semanticReview,'not_assessed');
    assert.equal(opening.counters[0].anchors[0].quote,records.at(-1));
    assert.equal(opening.sideSummary.activeCounters,1);
    const shrunk=await agent.focus(state,'q1',{depth:0});
    assert.equal(shrunk.truncated,true);assert.equal(shrunk.effective.direction,'S');
    const deep=await agent.focus(state,'q1',{depth:2});
    assert.ok(deep.nodes.some(n=>n.id==='middle'));
    assert.ok(deep.nodes.some(n=>n.id==='rowE'));
    const standalone=await render({data:state,lang,id:'q2'});
    const payload=JSON.parse(standalone.match(/id="payload" type="application\/json">(.+?)<\/script>/s)[1]);
    assert.deepEqual(Object.keys(payload).sort(),['data','id','lang']);
    assert.equal(payload.data.head,state.head);
  });
  test(lang+' · source and node withdrawals recompute the whole graph',async()=>{
    for(const [without,expected] of [[[],'SRU'],[['s1'],'UUU'],[['s2'],'URU'],[['s1','s2'],'UUU'],[['rowE'],'UUU'],[['decrease'],'URU'],[['q2'],'SXU']]){
      const record=run('list',file,...without.flatMap(k=>['--without',k]));
      assert.equal(record.items.map(r=>r.effective.direction).join(''),expected);
      const focus=await agent.focus(state,'q2',{without});
      assert.equal(focus.sideSummary.activeCounters,expected[1]==='R'?1:0);
      if(without.length)assert.equal(focus.ticket,null);
    }
    const original=await agent.focus(state,'q2');
    const replacement=await lens.revise(state,'s1',{title:'new.txt',text:'Revision\n'+state.seed.sources[1].text});
    const revised=await lens.load(replacement);
    assert.equal(lens.signal(revised,'q2').label,'stale');
    assert.equal(lens.signal(revised,'q2').counts.active,0);
    assert.equal(lens.signal(revised,'q1').sourceCheck,true);
    assert.deepEqual(await agent.focus(state,'q2'),original);
  });
}
test('chart refuses broken rows and responds to changed numbers',()=>{
  const rawData=raw('examples/cache/en/timings.txt');
  assert.throws(()=>measure(rawData.replace('E    240','A    240')));
  assert.throws(()=>measure(rawData.split('\n').slice(0,4).join('\n')));
  const different=measure(rawData.replace('120 ms','130 ms'));
  assert.deepEqual([different.newMedian,different.drop],[130,35]);
});
