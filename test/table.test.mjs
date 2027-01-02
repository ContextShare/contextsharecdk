import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import {act, button, create, h, mount, press} from './render.mjs';
import cdk from '../dist/index.js';

const { Table, sortControls, useColumnWidths } = cdk;
const columns = [
  {key:'title',header:'Session',min:100,initial:240},
  {key:'input',header:h('button',{type:'button'},'Sort'),label:'Input tokens',sort:'descending',min:96,initial:104},
  {key:'fixed',header:'Actions',min:64,initial:90,resizable:false},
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

function containerWidth(t) {
  let measure;
  mockGlobal(t,'ResizeObserver',class {
    constructor(callback) { measure=callback; }
    observe() {}
    disconnect() {}
  });
  return width => act(()=>measure([{contentRect:{width}}]));
}

function sortable(props) {
  const sorting = sortControls({
    labels:{input:'Most input',title:'Alphabetical'}, ascending:['title'], value:'input', ...props,
  });
  return h('div',null,sorting.select('Sort sessions'),sorting.direction(),
    example({columns:[
      {...columns[0],...sorting.column('title','Session')},
      {...columns[1],...sorting.column('input','Input tokens',
        h('button',{type:'button',onClick:props.help},'Help'))},
      columns[2],
    ]}));
}
function select(view,value) {
  act(()=>view.root.findByType('select').props.onChange({target:{value}}));
}

test('fixed rankings share the dropdown and header without offering unsupported actions', async () => {
  const changes = [];
  const change = (...args)=>changes.push(args);
  const view = await mount(sortable({change}));
  const active = () => view.root.findAllByType('th').filter(cell=>cell.props['aria-sort'])
    .map(cell=>[cell.props['aria-label'],cell.props['aria-sort']]);
  assert.deepEqual(active(),[['Input tokens','descending']]);
  assert.equal(button(view,'Sort by input tokens'),undefined);
  assert.equal(button(view,'Sort by actions'),undefined);
  assert.equal(button(view,'Sort ascending'),undefined);
  select(view,'input');
  select(view,'bogus');
  await press(view,'Sort by session');
  assert.deepEqual(changes,[['title','asc']]);
  assert.equal(view.root.findByType('select').props.value,'input');
  act(()=>view.update(sortable({change,value:'title'})));
  assert.deepEqual(active(),[['Session','ascending']]);
  assert.equal(button(view,'Sort by session'),undefined);
  select(view,'input');
  assert.deepEqual(changes,[['title','asc'],['input','desc']]);
  act(()=>view.unmount());
});

test('reversible sorts respect pending requests and ignore help and resize gestures', async () => {
  const changes = [];
  let helps = 0;
  const props = {order:'desc', change:(...args)=>changes.push(args), help:()=>{helps++;}};
  const view = await mount(sortable(props));
  await press(view,'Help');
  assert.equal(helps,1);
  key(view,'ArrowRight');
  const down = {clientX:100,pointerId:1,button:0,isPrimary:true,
    currentTarget:{setPointerCapture(){},hasPointerCapture:()=>true}};
  act(()=>handle(view).props.onPointerDown(down));
  act(()=>handle(view).props.onPointerMove({...down,clientX:120}));
  act(()=>handle(view).props.onLostPointerCapture());
  assert.equal(width(view),132);
  select(view,'input');
  assert.deepEqual(changes,[]);
  await press(view,'Sort by input tokens');
  act(()=>view.update(sortable({...props,busy:true})));
  await press(view,'Sort by session');
  await press(view,'Sort ascending');
  select(view,'title');
  assert.deepEqual(changes,[['input','asc']]);
  act(()=>view.update(sortable({...props,order:'asc'})));
  await press(view,'Sort descending');
  select(view,'title');
  assert.deepEqual(changes,[['input','asc'],['input','desc'],['title','asc']]);
  assert.equal(width(view),132);
  act(()=>view.unmount());
});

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

test('the final visible column follows saved widths, keyboard changes and column visibility', async t => {
  const viewport = containerWidth(t);
  let saved = '{"input":144,"fixed":360}';
  mockGlobal(t,'localStorage',{getItem:()=>saved,setItem:(_,value)=>{saved=value;}});
  const tracks = columns.map(column=>({...column,resizable:true}));
  const table = columns=>h(Table,{label:'Tracks',columns,storageKey:'tracks',scrollContainer:'parent'},
    h('tr',null,columns.map(column=>h('td',{key:column.key},column.key))));
  const view = await mount(table(tracks),{createNodeMock:()=>({})});
  const sizes = ()=>view.root.findAllByType('col').map(col=>col.props.style.width);
  const separators = ()=>view.root.findAllByProps({role:'separator'}).map(h=>h.props['aria-label']);
  viewport(660.75);
  assert.deepEqual(sizes(),[240,144,276]);
  assert.deepEqual(separators(),['Resize Session column','Resize Input tokens column']);
  key(view,'ArrowRight');
  assert.deepEqual(sizes(),[240,152,268]);
  act(()=>view.update(table(tracks.slice(0,2))));
  assert.deepEqual(sizes(),[240,420]);
  assert.deepEqual(separators(),['Resize Session column']);
  viewport(760);
  assert.deepEqual(sizes(),[240,520]);
  act(()=>view.update(table([tracks[0],tracks[2],tracks[1]])));
  assert.deepEqual(sizes(),[240,360,160]);
  assert.deepEqual(separators(),['Resize Session column','Resize Actions column']);
  act(()=>view.update(table(tracks)));
  assert.deepEqual(sizes(),[240,152,368]);
  assert.deepEqual(JSON.parse(saved),{input:152,fixed:360});
  act(()=>view.unmount());
});

test('aligned grids account for gaps, keep fixed controls and overflow only below minimum widths', async t => {
  const viewport = containerWidth(t);
  const tracks = [{key:'select',min:40,initial:40,resizable:false},...columns];
  function Grid({tracks}) {
    const {container,widths,total,handle} = useColumnWidths(undefined,tracks,32);
    return h('div',{ref:container,widths,total},tracks.map((track,i)=>h('div',{key:track.key},handle(i,track.key))));
  }
  const view = await mount(h(Grid,{tracks}),{createNodeMock:()=>({})});
  const measure = (size,widths,total=size)=>{
    viewport(size);
    const row = view.root.findAllByType('div')[0];
    assert.deepEqual(row.props.widths,widths);
    assert.equal(row.props.total,total);
  };
  measure(700,[40,240,104,284]);
  measure(400,[40,160,104,64]);
  measure(332,[40,100,96,64]);
  measure(290,[40,100,96,64],332);
  act(()=>view.update(h(Grid,{tracks:[columns[0]]})));
  measure(500,[468]);
  assert.equal(view.root.findAllByProps({role:'separator'}).length,0);
  act(()=>view.unmount());
});

test('ultrawide columns share one measured limit for keyboard, pointer, storage and reset', t => {
  const store = new Map([['wide','{"input":1600,"title":4801}']]);
  mockGlobal(t,'localStorage',{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)});
  let view;
  const viewport = containerWidth(t);
  const mount = () => {
    act(()=>{view=create(example({storageKey:'wide'}),{createNodeMock:()=>({})});});
    viewport(2594); // Up to 2400 available for Session before applying saved widths.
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
  assert.equal(title()['aria-valuenow'],240);
  assert.equal(title()['aria-valuemax'],4800);
  press('ArrowRight');
  assert.equal(title()['aria-valuenow'],248);
  press('ArrowLeft');
  assert.equal(title()['aria-valuenow'],240);
  drag(2192);
  assert.equal(title()['aria-valuetext'],'2432 pixels');
  act(()=>view.unmount());
  mount();
  assert.equal(title()['aria-valuenow'],2432);
  viewport(1194);
  assert.equal(title()['aria-valuenow'],240);
  assert.equal(JSON.parse(store.get('wide')).title,2432);
  viewport(2594);
  assert.equal(title()['aria-valuenow'],2432);
  drag(10000);
  press('ArrowRight');
  assert.equal(title()['aria-valuenow'],4800);
  assert.equal(title()['aria-valuemax'],4800);
  press('Home');
  assert.equal(title()['aria-valuenow'],240);
  assert.deepEqual(JSON.parse(store.get('wide')),{input:1600});
  press('ArrowLeft');
  act(()=>title().onDoubleClick());
  assert.equal(title()['aria-valuenow'],240);
  act(()=>view.unmount());
});
