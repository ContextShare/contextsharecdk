import {test} from 'node:test';
import assert from 'node:assert/strict';
import {act, h, button, press, json, mount} from './render.mjs';
import cdk from '../dist/index.js';

const {HistoryPopup,HistoryConflictError,pageHistory}=cdk;
const items=Array.from({length:5},(_,n)=>({
  id:String(5-n), text:'Content '+(5-n), time:'2026-12-'+(29-n)+'T04:00:00Z',
}));
const props={title:'Revision history',triggerLabel:'History for checkout',historyKey:'checkout/5',
  getId:item=>item.id, dateTime:item=>item.time, summary:item=>'Revision '+item.id, isCurrent:item=>item.id==='5',
  preview:item=>h('pre',null,item.text),loadPage:async cursor=>pageHistory(items,cursor,2)};
const scroll=async(view,n)=>act(async()=>{
  view.root.findByProps({'aria-label':'Versions, newest first'}).props.onScroll({
    currentTarget:{scrollTop:n*100,getBoundingClientRect:()=>({height:100})},
  });
});
const setup = (changes, options) => mount(h(HistoryPopup, {...props, ...changes}), options);

test('disable the trigger while the item is inaccessible and bound the mounted sheets',async()=>{
  const blocked=await setup({disabled:true});
  assert.equal(button(blocked,props.triggerLabel).props.disabled,true);
  await act(async()=>blocked.unmount());
  const all=Array.from({length:250},(_,i)=>({...items[0],id:String(i),text:'Snapshot '+i}));
  const view=await setup({loadPage:async()=>({items:all,next:null})});
  await press(view,props.triggerLabel);
  await scroll(view,125);
  assert.match(json(view),/Snapshot 125/);
  assert.equal(view.root.findAllByType('article').length,5);
  await act(async()=>view.unmount());
});

test('the icon does no private reads until opened and cancel releases every preview',async()=>{
  let pages=0;
  const view=await setup({loadPage:async cursor=>{pages++;return props.loadPage(cursor);}});
  assert.equal(pages,0);
  assert.equal(button(view,props.triggerLabel).props['aria-haspopup'],'dialog');
  await press(view,props.triggerLabel);
  assert.equal(pages,1);
  assert.equal(view.root.findByType('dialog').props['aria-labelledby'],view.root.findByType('h2').props.id);
  assert.match(json(view),/Content 5/);
  assert.doesNotMatch(json(view),/Content 4/);
  assert.equal(button(view,'Apply'),undefined);
  assert.equal(button(view,'Newer version').props.disabled,true);
  await press(view,'Cancel');
  assert.doesNotMatch(json(view),/Content|dialog".*Revision history/);
  await press(view,props.triggerLabel);
  assert.equal(pages,2);
  await act(async()=>view.unmount());
});

test('scroll and buttons traverse newer and older pages with a hover timestamp',async()=>{
  const calls=[];
  const view=await setup({loadPage:async before=>{calls.push(before);return props.loadPage(before);}});
  await press(view,props.triggerLabel);
  await scroll(view,1);
  assert.match(json(view),/Content 4/);
  assert.equal(button(view,'Apply'),undefined);
  await press(view,'Older version');
  assert.match(json(view),/Content 3/);
  assert.deepEqual(calls,[null,'2']);
  const tick=view.root.findAllByType('button').find(b=>b.props['aria-label']?.startsWith('Show version 1'));
  await act(async()=>tick.props.onMouseEnter());
  assert.equal(view.root.findByType('time').props.dateTime,items[0].time);
  await act(async()=>tick.props.onMouseLeave());
  assert.equal(view.root.findByType('time').props.dateTime,items[2].time);
  await scroll(view,4);
  assert.match(json(view),/Content 1/);
  assert.equal(button(view,'Older version').props.disabled,true);
  await press(view,'Newer version');
  assert.match(json(view),/Content 2/);
  assert.deepEqual(calls,[null,'2','4']);
  await act(async()=>view.unmount());
});

test('the overlay keeps a focused timestamp through pointer changes and failed previews',async()=>{
  const view=await setup({loadPage:async()=>({items,next:null}),loadRevision:async()=>{throw Error();}});
  await press(view,props.triggerLabel);
  const dialog=view.root.findByType('dialog');
  const footer=dialog.findByType('footer');
  assert.equal(footer.parent,dialog);
  const time=()=>footer.findByType('time').props.dateTime;
  assert.ok(button(view,'Retry revision'));
  assert.equal(time(),items[0].time);
  const marks=dialog.findAllByType('button').filter(b=>b.props['aria-label']?.startsWith('Show version '));
  await act(async()=>marks[3].props.onMouseEnter());
  await act(async()=>marks[1].props.onFocus());
  assert.equal(time(),items[1].time);
  await act(async()=>marks[2].props.onMouseEnter());
  assert.equal(time(),items[2].time);
  await act(async()=>marks[2].props.onMouseLeave());
  assert.equal(time(),items[1].time);
  await act(async()=>marks[1].props.onBlur());
  assert.equal(time(),items[0].time);
  assert.equal(button(view,'Apply'),undefined);
  await act(async()=>view.unmount());
});

test('short screens keep the selected mark and keyboard paging preserves the scroll position on resize',async()=>{
  let height=224,resize;
  const win={
    ResizeObserver:class {
      constructor(callback) { resize=callback; }
      observe() {}
      disconnect() {}
    },
    getComputedStyle:()=>({fontSize:'16px'}),
  };
  const deck={ownerDocument:{defaultView:win},getBoundingClientRect:()=>({height}),
    addEventListener(){},removeEventListener(){}};
  const view=await setup({}, {createNodeMock:el=>el.props['aria-label']==='Versions, newest first'?deck:null});
  await press(view,props.triggerLabel);
  await act(async()=>resize());
  const dialog=view.root.findByType('dialog');
  const marks=()=>dialog.findAllByType('button').filter(b=>b.props['aria-label']?.startsWith('Show version '));
  const key=async key=>act(async()=>dialog.props.onKeyDown({target:deck,key,preventDefault(){},stopPropagation(){}}));
  await key('ArrowDown');
  await key('PageDown');
  await key('ArrowDown');
  assert.equal(marks().length,3);
  assert.ok(marks().at(-1).props['aria-current']);
  assert.equal(deck.scrollTop,3*height);
  assert.match(json(view),/Content 2/);
  height=640;
  await act(async()=>resize());
  assert.equal(marks().length,4);
  assert.equal(deck.scrollTop,3*height);
  await key('PageUp');
  await key('ArrowUp');
  assert.equal(deck.scrollTop,height);
  assert.match(json(view),/Content 4/);
  await act(async()=>view.unmount());
});

test('detail reads cancel on scroll and a new identity unmounts the selected item',async()=>{
  const reads=[];
  const view=await setup({loadRevision:(item,signal)=>new Promise(done=>reads.push({item,signal,done}))});
  await press(view,props.triggerLabel);
  assert.equal(view.root.findByType('time').props.dateTime,items[0].time);
  await press(view,'Older version');
  assert.equal(view.root.findByType('time').props.dateTime,items[1].time);
  assert.equal(reads.length,2);
  assert.ok(reads[0].signal.aborted);
  await act(async()=>{reads[0].done({text:'stale'});reads[1].done({text:'reviewed'});});
  assert.match(json(view),/reviewed/);
  assert.doesNotMatch(json(view),/stale/);
  await act(async()=>view.update(h(HistoryPopup,{...props,historyKey:'new-owner'})));
  assert.ok(reads[1].signal.aborted);
  assert.equal(view.root.findAllByType('dialog').length,0);
  assert.doesNotMatch(json(view),/reviewed/);
  await act(async()=>view.unmount());
});

test('duplicate versions, looping pages and untrusted server errors never enable a restore',async()=>{
  let attempt=0;
  const view=await setup({onRestore:()=>assert.fail(),loadPage:async before=>{
    if (!before) return props.loadPage(before);
    if (++attempt===1) return {items:[items[1]],next:null};
    if (attempt===2) return {items:[items[2]],next:before};
    if (attempt===3) throw Error('private server details');
    if (attempt===4) throw new HistoryConflictError('Reviewed version changed.');
    return props.loadPage(before);
  }});
  await press(view,props.triggerLabel);
  await scroll(view,2);
  for (let i=0;i<4;i++) {
    assert.equal(button(view,'Apply'),undefined);
    assert.doesNotMatch(json(view),/private server details/);
    if (i===3) assert.match(json(view),/Reviewed version changed/);
    await press(view,'Retry history');
  }
  assert.match(json(view),/Content 3/);
  await act(async()=>view.unmount());
});

test('Apply is explicit, locked to the reviewed item, and single-submit with confirmation',async t=>{
  const calls=[];
  let finish;
  const old=globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame=fn=>fn();
  t.after(()=>{if (!old) delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=old;});
  const view=await setup({onRestore:item=>new Promise(done=>{calls.push(item);finish=done;}),
    canRestore:item=>item.id==='3',confirmRestore:'Copy as new version?'});
  await press(view,props.triggerLabel);
  assert.equal(button(view,'Apply'),undefined);
  await scroll(view,1);
  assert.equal(button(view,'Apply'),undefined);
  await scroll(view,2);
  await press(view,'Apply');
  assert.ok(button(view,'Older version').props.disabled);
  assert.match(json(view),/Copy as new version/);
  await scroll(view,0);
  await press(view,'Keep reviewing');
  assert.deepEqual(calls,[]);
  assert.match(json(view),/Content 3/);
  await press(view,'Apply');
  const commit=button(view,'Confirm apply').props.onClick;
  await act(async()=>{commit();commit();});
  assert.ok(button(view,'Cancel').props.disabled);
  assert.deepEqual(calls,[items[2]]);
  await act(async()=>finish());
  assert.equal(view.root.findAllByType('dialog').length,0);
  await act(async()=>view.unmount());
});

test('rejected writes keep the reviewed version visible and never show private details',async()=>{
  const view=await setup({confirmRestore:'Restore?',onRestore:async()=>{throw Error('private server details');}});
  await press(view,props.triggerLabel);
  await press(view,'Older version');
  await press(view,'Apply');
  await press(view,'Confirm apply');
  assert.match(json(view),/could not save/);
  assert.doesNotMatch(json(view),/private server details/);
  assert.match(json(view),/Content 4/);
  assert.ok(!button(view,'Apply').props.disabled);
  await act(async()=>view.unmount());
});
