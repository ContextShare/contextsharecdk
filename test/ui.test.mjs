import { test } from 'node:test';
import assert from 'node:assert/strict';
import {useEffect} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {act, create, h} from './render.mjs';
import cdk from '../dist/index.js';

const { Table, Pager, cursorPages, Widget, lazyComponent, formatBytes } = cdk;

test('byte labels use binary boundaries and the requested display precision', () => {
  assert.equal(formatBytes(0), (0).toLocaleString() + ' B');
  assert.equal(formatBytes(1023), (1023).toLocaleString() + ' B');
  for (const [index, unit] of ['KiB', 'MiB', 'GiB', 'TiB', 'PiB'].entries()) {
    assert.equal(formatBytes(1024 ** (index + 1)), (1).toLocaleString() + ' ' + unit);
  }
  assert.equal(formatBytes(1280), (1.3).toLocaleString() + ' KiB');
  assert.equal(formatBytes(1280, 2), (1.25).toLocaleString() + ' KiB');
});

test('tables keep column and row headers, captions, sort order and escaping', () => {
  const table = renderToStaticMarkup(h(Table, {label:'Files', caption:'<private>', busy:true,
    columns:[{key:'name',header:'Name',sort:'ascending'},{key:'size',header:'Size'}]},
    h('tr',null,h('th',{scope:'row'},'Notes'),h('td',null,'234'))));
  assert.match(table, /aria-label="Files" aria-busy="true"/);
  assert.match(table, /<caption class="sr-only">&lt;private&gt;<\/caption>/);
  assert.match(table, /<th scope="col"[^>]*aria-sort="ascending">Name/);
  assert.match(table, /<th scope="row">Notes/);
});

test('counted pagination handles boundaries and text alternatives', () => {
  const pages = [];
  const props = {label:'files',total:11,limit:10,change:page=>pages.push(page)};
  const view = create(h(Pager,{...props,page:1}));
  const [prev, next] = view.root.findAllByType('button');
  assert.equal(prev.props.disabled,true);
  assert.equal(next.props['aria-label'],'Next files');
  next.props.onClick();
  view.update(h(Pager,{...props,page:2}));
  assert.equal(next.props.disabled,true);
  prev.props.onClick();
  assert.deepEqual(pages,[2,1]);
  for (const total of [0,1,10]) {
    view.update(h(Pager,{...props,page:1,total}));
    assert.equal(view.toJSON(),null);
  }
});

test('pager buttons use mobile targets by default and respect custom classes', () => {
  assert.equal(cdk.styles.touchTarget, cdk.touchTarget);
  for (const options of [{total:30,limit:10,edges:true},{hasMore:true,compact:false}]) {
    const props = {label:'Sessions',page:2,change:()=>{},...options};
    const view = create(h(Pager,props));
    const classes = () => view.root.findAllByType('button').map(b=>b.props.className);
    const defaults = classes();
    assert.equal(defaults.length,options.edges ? 4 : 2);
    for (const name of defaults) {
      assert.ok(name.includes(cdk.styles.button));
      assert.ok(name.includes(cdk.touchTarget));
    }
    view.update(h(Pager,{...props,buttonClassName:'custom'}));
    assert.deepEqual(classes(),defaults.map(()=>'custom'));
  }
});

test('counted pagers can jump to the first and last pages with separate button names', () => {
  const calls = [];
  const props = {label:'Session',page:2,total:30,limit:10,edges:true,change:page=>calls.push(page)};
  const view = create(h(Pager,props));
  const buttons = () => view.root.findAllByType('button');
  assert.deepEqual(buttons().map(b=>b.props['aria-label']),['First page','Previous page','Next page','Last page']);
  for (const action of buttons()) action.props.onClick();
  assert.deepEqual(calls,[1,1,3,3]);
  view.update(h(Pager,{...props,page:1}));
  assert.deepEqual(buttons().map(b=>!!b.props.disabled),[true,true,false,false]);
  view.update(h(Pager,{...props,page:3}));
  assert.deepEqual(buttons().map(b=>!!b.props.disabled),[false,false,true,true]);
  view.update(h(Pager,{label:'History',page:1,hasMore:true,edges:true,change:()=>{}}));
  assert.deepEqual(buttons().map(b=>b.props['aria-label']),['Previous History','Next History']);
});

test('unknown totals support closing pages and pending requests', () => {
  const props = {label:'Approval history',page:2,hasMore:false,change:()=>{},compact:false};
  const view = create(h(Pager,props));
  const [prev,next] = view.root.findAllByType('button');
  assert.equal(prev.children[0],'Previous');
  assert.equal(next.props.disabled,true);
  assert.deepEqual(view.root.findByType('span').children,['Page ','2']);
  view.update(h(Pager,{...props,hasMore:true,busy:true}));
  assert.ok(view.root.findAllByType('button').every(b=>b.props.disabled));
});

test('cursor navigation stops on a repeated notification cursor and keeps the way back', () => {
  let cursors = [];
  const page = next => h(Pager, {label:'Inbox',compact:false,previousText:'Newer',nextText:'Older',
    ...cursorPages(cursors,next,values=>{cursors=values;})});
  const token = 'event/12?at=14+05';
  const view = create(page(token));
  const buttons = () => view.root.findAllByType('button');
  buttons()[1].props.onClick();
  assert.deepEqual(cursors,[token]);
  view.update(page(token));
  assert.equal(view.root.findByType('nav').props['aria-label'],'Inbox pages');
  assert.deepEqual(view.root.findByProps({'aria-live':'polite'}).children,['Page ','2']);
  assert.equal(buttons()[1].props.disabled,true);
  buttons()[0].props.onClick();
  assert.deepEqual(cursors,[]);
  view.update(page(null));
  assert.equal(view.toJSON(),null);
});

test('directional text preserves cursor navigation and the names of counted edge actions', () => {
  const calls = [];
  const names = {previousText:'Newer',nextText:'Older'};
  const props = {label:'Rule timeline',page:2,change:page=>calls.push(page)};
  const view = create(h(Pager,{...props,...names,compact:false,hasMore:true}));
  const buttons = () => view.root.findAllByType('button');
  assert.equal(view.root.findByType('nav').props['aria-label'],'Rule timeline pages');
  assert.deepEqual(buttons().map(b=>b.children[0]),['Newer','Older']);
  for (const action of buttons()) action.props.onClick();
  assert.deepEqual(calls,[1,3]);
  view.update(h(Pager,{...props,...names,total:9,limit:3,edges:true}));
  assert.deepEqual(buttons().map(b=>b.props['aria-label']),['First page','Newer','Older','Last page']);
  view.update(h(Pager,{...props,hasMore:true,compact:false,nextText:'More sessions',busy:true}));
  assert.deepEqual(buttons().map(b=>b.children[0]),['Previous','More sessions']);
  assert.ok(buttons().every(b=>b.props.disabled));
});

function toggle(view, open, nested=false) {
  const currentTarget = {open};
  return act(async () => view.root.findByType('details').props.onToggle({
    currentTarget, target:nested?{}:currentTarget
  }));
}

test('collapsed and nested disclosures stay quiet and only code is shared on reopen', async () => {
  let loaded=0, mounted=0;
  function Panel({id}) {
    useEffect(()=>{mounted++;return ()=>{mounted--;};},[]);
    return h('span',null,id);
  }
  const Lazy = lazyComponent('details',async()=>{loaded++;return Panel;});
  const item = id=>h(Widget,{title:'History'},h(Lazy,{id}));
  const view = create(item('a'));
  assert.equal(loaded,0);
  await toggle(view,true);
  assert.equal(loaded,1);
  assert.equal(mounted,1);
  await toggle(view,false,true);
  assert.equal(mounted,1);
  await toggle(view,false);
  assert.equal(mounted,0);
  view.update(item('b'));
  await toggle(view,true);
  assert.equal(loaded,1);
  assert.deepEqual(view.root.findByType('span').children,['b']);
  await act(async()=>view.unmount());
  assert.equal(mounted,0);
});

test('failed imports can be retried without displaying the error payload', async () => {
  let calls = 0;
  const Deferred = lazyComponent('preview',async()=>{
    if (++calls === 1) throw Error('private path');
    return () => h('b',null,'ready');
  });
  let view;
  await act(async()=>{ view = create(h(Deferred)); });
  assert.doesNotMatch(JSON.stringify(view.toJSON()),/private path/);
  await act(async()=>view.root.findByType('button').props.onClick());
  assert.equal(calls,2);
  assert.deepEqual(view.root.findByType('b').children,['ready']);
});

test('closing during an import never mounts hidden content', async () => {
  let finish, mounted = false;
  const Lazy = lazyComponent('preview',()=>new Promise(resolve=>{finish=resolve;}));
  const view = create(h(Widget,{title:'Details'},h(Lazy)));
  await toggle(view,true);
  assert.equal(view.root.findByType('p').props.role,'status');
  await toggle(view,false);
  await act(async()=>finish(()=>{mounted=true;return null;}));
  assert.equal(mounted,false);
});
