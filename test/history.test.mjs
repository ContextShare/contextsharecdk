import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import renderer from 'react-test-renderer';
import cdk from '../dist/index.js';
import revisions from '../dist/revisions.js';

const {act,create}=renderer;
const {createElement:h}=React;
const {VersionHistory, HistoryConflictError, pageHistory}=cdk;
const props = {title:'History',historyKey:'file-a',getId:item=>item.id,
  summary:item=>item.id,preview:item=>h('pre',null,item.text),isCurrent:item=>item.id==='2',
  loadPage:async()=>({items:[{id:'2',text:'New'},{id:'1',text:'Old'}],next:null})};
async function render(changes={}) {
  let view;
  await act(async()=>{view=create(h(VersionHistory,{...props,...changes}));});
  return view;
}
const json = view=>JSON.stringify(view.toJSON());
const buttons=view=>view.root.findAllByType('button');
const button=(view,name)=>buttons(view).find(b=>b.children.join('')===name);
const press=async(view,name)=>act(async()=>button(view,name).props.onClick());
const toggle=async(view,n,open=true)=>act(async()=>{
  const currentTarget={open};
  view.root.findAllByType('details')[n].props.onToggle({currentTarget,target:currentTarget});
});

test('history pages validate offsets, ids and forward progress',()=>{
  assert.deepEqual(pageHistory([1,2,3],null,2),{items:[1,2],next:'2'});
  assert.deepEqual(pageHistory([1,2,3],'2',2),{items:[3],next:null});
  assert.deepEqual(pageHistory([],null),{items:[],next:null});
  for (const cursor of ['','03','1.1','-1','5','1e1','NaN']) {
    assert.throws(()=>pageHistory([1,2,3],cursor,2),RangeError);
  }
  assert.throws(()=>pageHistory([],null,0),RangeError);
  const check=(items,next=null)=>revisions.checkedPage({items,next},id=>id,['seen']);
  assert.throws(()=>check(['same','same']));
  assert.throws(()=>check(['a'],'seen'));
  assert.throws(()=>check([],'more'));
  assert.throws(()=>check(['']));
});

test('closed panels load nothing, nested previews mount on demand and read-only views offer no writes',async()=>{
  let loads=0, previews=0;
  const view=await render({loadPage:async()=>{loads++;return props.loadPage();},
    preview:item=>{previews++;return h('pre',null,item.text);}});
  assert.equal(loads,0);
  await toggle(view,0);
  assert.equal(loads,1);
  assert.equal(previews,0);
  assert.match(json(view),/Current/);
  await toggle(view,2);
  assert.equal(previews,1);
  assert.match(json(view),/Old/);
  assert.equal(buttons(view).length,0);
  await toggle(view,0,false);
  assert.doesNotMatch(json(view),/Old/);
  await toggle(view,0);
  assert.equal(loads,2);
  assert.equal(previews,1);
});

test('per-page request cursors work in both directions and do not carry previews across pages',async()=>{
  const seen=[];
  const view=await render({expanded:true,loadPage:async before=>{
    seen.push(before);
    return pageHistory((await props.loadPage()).items,before,1);
  }});
  await toggle(view,0);
  assert.match(json(view),/New/);
  await press(view,'Next');
  assert.doesNotMatch(json(view),/New/);
  assert.equal(button(view,'Next').props.disabled,true);
  await press(view,'Previous');
  assert.deepEqual(seen,[null,'1',null]);
});

test('a new key cancels an old read and ignores an uncooperative loader',async()=>{
  let release,signal;
  const view=await render({expanded:true,loadPage:(_,s)=>new Promise(resolve=>{release=resolve;signal=s;})});
  assert.match(json(view),/Loading/);
  await act(async()=>view.update(h(VersionHistory,{...props,historyKey:'file-b',expanded:true,
    loadPage:async()=>({items:[],next:null}),empty:'No edits'})));
  assert.ok(signal.aborted);
  await act(async()=>release(await props.loadPage()));
  assert.match(json(view),/No edits/);
  assert.doesNotMatch(json(view),/Current/);
});

test('revision loaders cancel on close and rerendering inline functions does not refetch',async()=>{
  const reads=[];
  const view=await render({expanded:true,loadRevision:(_,signal)=>new Promise(done=>reads.push({signal,done}))});
  assert.equal(reads.length,0);
  await toggle(view,1);
  await toggle(view,1,false);
  assert.ok(reads[0].signal.aborted);
  await toggle(view,1);
  await act(async()=>{reads[1].done({text:'Right'});reads[0].done({text:'Wrong'});});
  await act(async()=>view.update(h(VersionHistory,{...props,expanded:true,loadRevision:async()=>({text:'Unwanted'})})));
  assert.match(json(view),/Right/);
  assert.doesNotMatch(json(view),/Wrong|Unwanted/);
});

test('retry masks backend details and exposes only intentional conflict text',async()=>{
  let attempt=0;
  const view=await render({expanded:true,loadPage:async()=>{
    if (++attempt===1) throw new Error('internal/private');
    if (attempt===2) throw new HistoryConflictError('Refresh the reviewed version.');
    return props.loadPage();
  }});
  assert.doesNotMatch(json(view),/internal/);
  await press(view,'Retry history');
  assert.match(json(view),/Refresh the reviewed version/);
  await press(view,'Retry history');
  assert.match(json(view),/Current/);
});

test('edit and restore respect permissions, cancellation, current version and pending writes',async t=>{
  const calls=[];
  let finish;
  const oldWindow=globalThis.window;
  t.after(()=>{if (oldWindow===undefined) delete globalThis.window; else globalThis.window=oldWindow;});
  let allow=false;
  globalThis.window={confirm:message=>message==='Proceed?' && allow};
  const view=await render({expanded:true,onEdit:item=>{calls.push('edit '+item.id);},
    canEdit:item=>item.id==='2',onRestore:item=>new Promise(done=>{calls.push('restore '+item.id);finish=done;}),
    confirmRestore:'Proceed?'});
  await toggle(view,0);
  assert.equal(button(view,'Restore version'),undefined);
  await press(view,'Edit as new version');
  await toggle(view,1);
  assert.equal(buttons(view).length,2);
  await press(view,'Restore version');
  assert.deepEqual(calls,['edit 2']);
  allow=true;
  const run=button(view,'Restore version').props.onClick;
  await act(async()=>{run();run();});
  assert.ok(buttons(view).every(b=>b.props.disabled));
  assert.deepEqual(calls,['edit 2','restore 1']);
  await act(async()=>finish());
  assert.ok(buttons(view).every(b=>!b.props.disabled));
});

test('a failed mutation never replaces another version and offers no unauthorized action',async()=>{
  const view=await render({expanded:true,canRestore:()=>false,onRestore:()=>assert.fail(),
    onEdit:async()=>{throw new HistoryConflictError('The current head changed.');}});
  await toggle(view,1);
  assert.equal(button(view,'Restore version'),undefined);
  await press(view,'Edit as new version');
  assert.match(json(view),/current head changed/);
  assert.match(json(view),/Old/);
});
