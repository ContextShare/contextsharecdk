import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import renderer from 'react-test-renderer';
import cdk from '../dist/index.js';

const { Table } = cdk;
const { createElement:h } = React;
const { act, create } = renderer;
const columns = [
  {key:'title',header:'Session',min:100,initial:240},
  {key:'input',header:h('button',{type:'button'},'Sort'),label:'Input tokens',sort:'descending',min:96,initial:104},
  {key:'fixed',header:'Actions',initial:90,resizable:false},
];
const example = props => h(Table,{label:'Comparison',columns,...props},
  h('tr',null,h('th',{scope:'row'},'Sample'),h('td',null,'35'),h('td',null,'Open')));
const handle = view => view.root.findByProps({'aria-label':'Resize Input tokens column'});
const width = view => handle(view).props['aria-valuenow'];
function key(view,value) {
  let prevented = false;
  act(()=>handle(view).props.onKeyDown({key:value,preventDefault(){prevented=true;}}));
  return prevented;
}

function mockGlobal(t,name,value) {
  const original = Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name];});
}

test('sortable headers and named vertical separators stay independent, with responsive and fixed opt-outs', () => {
  const html = renderToStaticMarkup(example({resizeAt:'xl'}));
  assert.match(html,/aria-sort="descending"><button type="button">Sort<\/button><span role="separator"/);
  assert.match(html,/aria-label="Resize Input tokens column" aria-orientation="vertical"/);
  assert.match(html,/hidden xl:table-column-group/);
  assert.match(html,/hidden xl:flex/);
  assert.doesNotMatch(html,/Resize Actions column/);
  assert.doesNotMatch(renderToStaticMarkup(example({resizable:false})),/separator|colgroup|table-width/);
  const natural = renderToStaticMarkup(example({columns:columns.map(({initial,...column})=>column)}));
  assert.match(natural,/Resize Session column/);
  assert.doesNotMatch(natural,/colgroup|table-width/);
});

test('arrow and pointer changes clamp to limits, reset one column, and retain widths through reorder', () => {
  let view;
  act(()=>{view=create(example());});
  assert.equal(width(view),104);
  assert.equal(key(view,'ArrowLeft'),true);
  key(view,'ArrowLeft');
  assert.equal(width(view),96);
  key(view,'ArrowRight');
  assert.equal(width(view),104);
  assert.equal(key(view,'Tab'),false);
  let captured;
  const currentTarget = {
    setPointerCapture(id){captured=id;}, hasPointerCapture(id){return captured===id;},
  };
  const down = {currentTarget,clientX:100,pointerId:10,button:0,isPrimary:true};
  act(()=>handle(view).props.onPointerDown(down));
  act(()=>handle(view).props.onPointerMove({...down,clientX:200}));
  assert.equal(width(view),204);
  act(()=>handle(view).props.onPointerMove({...down,clientX:2200}));
  assert.equal(width(view),1600);
  act(()=>handle(view).props.onLostPointerCapture());
  act(()=>handle(view).props.onPointerMove({...down,clientX:400}));
  assert.equal(width(view),1600);
  act(()=>view.update(example({columns:[...columns].reverse()})));
  assert.equal(width(view),1600);
  act(()=>handle(view).props.onDoubleClick());
  assert.equal(width(view),104);
  key(view,'ArrowRight');
  assert.equal(width(view),112);
  key(view,'Home');
  assert.equal(width(view),104);
  act(()=>view.unmount());
});

test('saved widths stay scoped, exclude invalid values, and degrade gracefully without storage', t => {
  const store = new Map([['one','{"input":144,"hidden":99,"fixed":140,"title":-1}'],['two','not JSON']]);
  mockGlobal(t,'localStorage',{
    getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),
  });
  let view;
  act(()=>{view=create(example({storageKey:'one'}));});
  assert.equal(width(view),144);
  assert.deepEqual(view.root.findAllByType('col').map(c=>c.props.style.width),[240,144,90]);
  key(view,'ArrowRight');
  assert.equal(JSON.parse(store.get('one')).hidden,99);
  act(()=>view.update(example({storageKey:'two'})));
  assert.equal(width(view),104);
  assert.equal(JSON.parse(store.get('one')).input,152);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('blocked');}});
  act(()=>view.update(example({storageKey:'blocked'})));
  key(view,'ArrowRight');
  assert.equal(width(view),112);
  act(()=>view.unmount());
});

test('ultrawide columns share one measured limit for keyboard, pointer, storage and reset', t => {
  const store = new Map([['wide','{"input":1600,"title":4801}']]);
  mockGlobal(t,'localStorage',{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)});
  let view, measure;
  mockGlobal(t,'ResizeObserver',class {
    constructor(callback) { measure=callback; }
    observe() {}
    disconnect() {}
  });
  const viewport = width => act(()=>measure([{contentRect:{width}}]));
  const mount = () => {
    act(()=>{view=create(example({storageKey:'wide'}),{createNodeMock:()=>({})});});
    viewport(2594); // 2400 available after the two other natural widths.
  };
  const title = () => view.root.findByProps({'aria-label':'Resize Session column'}).props;
  const press = key => act(()=>title().onKeyDown({key,preventDefault(){}}));
  const drag = delta => {
    const down = {clientX:100,pointerId:1,button:0,isPrimary:true,
      currentTarget:{setPointerCapture(){},hasPointerCapture:()=>true}};
    act(()=>title().onPointerDown(down));
    act(()=>title().onPointerMove({...down,clientX:100+delta}));
    act(()=>title().onLostPointerCapture());
  };
  mount();
  assert.equal(width(view),1600);
  assert.equal(title()['aria-valuenow'],2400);
  assert.equal(title()['aria-valuemax'],4800);
  press('ArrowRight');
  assert.equal(title()['aria-valuenow'],2408);
  press('ArrowLeft');
  assert.equal(title()['aria-valuenow'],2400);
  drag(32);
  assert.equal(title()['aria-valuetext'],'2432 pixels');
  act(()=>view.unmount());
  mount();
  assert.equal(title()['aria-valuenow'],2432);
  viewport(1194);
  assert.equal(title()['aria-valuenow'],1000);
  assert.equal(JSON.parse(store.get('wide')).title,2432);
  viewport(2594);
  assert.equal(title()['aria-valuenow'],2432);
  drag(10000);
  press('ArrowRight');
  assert.equal(title()['aria-valuenow'],4800);
  assert.equal(title()['aria-valuemax'],4800);
  press('Home');
  assert.equal(title()['aria-valuenow'],2400);
  assert.deepEqual(JSON.parse(store.get('wide')),{input:1600});
  press('ArrowLeft');
  act(()=>title().onDoubleClick());
  assert.equal(title()['aria-valuenow'],2400);
  act(()=>view.unmount());
});
