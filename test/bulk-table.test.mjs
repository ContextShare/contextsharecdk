import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {act, create, h, button, buttons, press, json as text} from './render.mjs';
import cdk from '../dist/index.js';

const {BulkTable,SelectionCheckbox} = cdk;
const rows = ['a','b','c','d'].map(id => ({id}));
const basic = {id:'copy', label:'Copy', run:() => ({keepSelection:true, message:'Copied.'})};
const props = {label:'Notes',rows,rowId:row=>row.id,rowLabel:row=>'note '+row.id,
  columns:[{key:'name',header:'Name'}],pageSize:2,operations:[basic],
  renderCells:(row,checked,locked)=>h('th',{scope:'row','data-selected':checked,'data-locked':locked},row.id)};
function render(extra = {}, options) {
  let view;
  act(()=>{view=create(h(BulkTable,{...props,...extra}),options);});
  return view;
}
function update(view,extra) {act(()=>view.update(h(BulkTable,{...props,...extra})));}
const inputs = view=>view.root.findAllByType('input');
const check = (view,index=0)=>act(()=>inputs(view)[index].props.onChange());
const checked = view=>inputs(view).slice(1).map(c=>c.props.checked);

test('row controls, table header, empty state and pager are accessible',()=>{
  const many=Array.from({length:280},(_,i)=>({id:String(i)}));
  const markup = renderToStaticMarkup(h(BulkTable,{...props,rows:many,pageSize:20}));
  assert.match(markup, /<table aria-label="Notes"/);
  assert.match(markup, /<th scope="col"[^>]*>Name/);
  assert.match(markup, /Select rows on this page/);
  assert.doesNotMatch(markup,/role="separator"/);
  assert.match(markup, /Select note 19/);
  assert.doesNotMatch(markup, /Select note 20/);
  assert.match(markup, /Select all 280 matching rows/);
  assert.match(markup, /Next Notes/);
  const view=render({rows:[],empty:'No notes.'});
  assert.equal(inputs(view)[0].props.disabled,true);
  assert.equal(button(view,'Copy').props.disabled,true);
  assert.equal(view.root.findByType('td').props.colSpan,2);
  assert.match(text(view),/No notes\./);
});

test('a table without bulk operations has only data columns, even when empty',()=>{
  const options={operations:[],rowLabel:assert.fail,selectable:assert.fail};
  const html=renderToStaticMarkup(h(BulkTable,{...props,...options}));
  assert.doesNotMatch(html,/Notes selection|checkbox|Clear selection|Select all|0 selected/);
  assert.doesNotMatch(html,/role="separator"/);
  assert.match(html,/Next Notes/);
  const columns=[...props.columns,{key:'date',header:'Date'}];
  const view=render({...options,columns,rows:[],empty:'Nothing here.'});
  assert.equal(view.root.findAllByProps({scope:'col'}).length,2);
  assert.match(text(view),/Resize Name column/);
  assert.doesNotMatch(text(view),/Resize Date column/);
  assert.equal(view.root.findByType('td').props.colSpan,2);
  assert.equal(inputs(view).length,0);
  assert.equal(buttons(view).length,0);
  assert.match(text(view),/Nothing here\./);
});

test('removing bulk operations keeps the page and widths while clearing selections across pages',async()=>{
  const data={
    columns:[...props.columns,{key:'date',header:'Date'}],
    renderCells:(row,selected)=>[
      h('th',{key:'name',scope:'row','data-selected':selected},row.id),
      h('td',{key:'date'},'Jan 2'),
    ],
  };
  const view=render(data);
  const handle=()=>view.root.findByProps({'aria-label':'Resize Name column'});
  const visible=()=>view.root.findAllByProps({scope:'row'}).map(cell=>cell.children[0]);
  const width=handle().props['aria-valuenow'];
  act(()=>handle().props.onKeyDown({key:'ArrowRight',preventDefault(){}}));
  await press(view,'Select all 4 matching rows');
  await press(view,'Copy');
  await press(view,'Next Notes');
  assert.deepEqual(checked(view),[true,true]);
  update(view,{...data,operations:[]});
  assert.deepEqual(visible(),['c','d']);
  assert.equal(inputs(view).length,0);
  assert.equal(view.root.findAllByProps({scope:'col'}).length,2);
  assert.equal(view.root.findAllByType('td').length,2);
  assert.equal(view.root.findAllByProps({'data-selected':true}).length,0);
  assert.equal(handle().props['aria-valuenow'],width+8);
  assert.doesNotMatch(text(view),/Notes selection|Copied|Clear selection/);
  await press(view,'Previous Notes');
  assert.deepEqual(visible(),['a','b']);
  update(view,data);
  assert.equal(handle().props['aria-valuenow'],width+8);
  assert.deepEqual(checked(view),[false,false]);
  assert.equal(button(view,'Copy').props.disabled,true);
  assert.doesNotMatch(text(view),/Copied/);
  await press(view,'Next Notes');
  assert.deepEqual(checked(view),[false,false]);
  check(view,1);
  await press(view,'Copy');
  assert.deepEqual(checked(view),[true,false]);
  assert.match(text(view),/Copied\./);
});

test('removing actions cancels a review without locking the pager or reviving confirmation',async()=>{
  const options={operations:[{id:'save',label:'Save',review:()=>'Review changes',run:assert.fail}]};
  const view=render(options);
  check(view);
  await press(view,'Save');
  assert.ok(button(view,'Confirm Save'));
  update(view,{operations:[]});
  assert.equal(button(view,'Confirm Save'),undefined);
  assert.equal(view.root.findAllByProps({'data-locked':true}).length,0);
  await press(view,'Next Notes');
  update(view,options);
  assert.equal(button(view,'Confirm Save'),undefined);
  assert.equal(button(view,'Save').props.disabled,true);
  assert.doesNotMatch(text(view),/Review changes|Review the rows again/);
});

test('a visible selection label stays mixed while a transcript change is pending',()=>{
  const input = {};
  const options = {label:'Select all',showLabel:true,checked:false,mixed:true,disabled:true,toggle:()=>{}};
  const view = create(h(SelectionCheckbox,options), {createNodeMock:()=>input});
  assert.equal(view.root.findByType('label').children.at(-1),'Select all');
  assert.equal(input.indeterminate,true);
  assert.equal(inputs(view)[0].props['aria-checked'],'mixed');
  assert.equal(inputs(view)[0].props.disabled,true);
  view.update(h(SelectionCheckbox,{...options,checked:true,mixed:false,disabled:false}));
  assert.equal(input.indeterminate,false);
  assert.equal(inputs(view)[0].props.checked,true);
});

test('partial page header is mixed and page selection preserves other pages',async()=>{
  const header={};
  const region={};
  const view = render({}, {createNodeMock:el=>el.props['aria-label']==='Select rows on this page'
    ? header : el.props.role==='region' ? region : null});
  assert.equal(header.indeterminate,false);
  check(view,2);
  assert.equal(header.indeterminate,true);
  assert.equal(inputs(view)[0].props['aria-checked'],'mixed');
  assert.equal(view.root.findByProps({scope:'row','data-selected':true}).children[0],'b');
  check(view);
  assert.equal(header.indeterminate,false);
  assert.deepEqual(checked(view),[true,true]);
  region.scrollTop=210;
  await press(view,'Next Notes');
  assert.equal(region.scrollTop,0);
  assert.deepEqual(checked(view),[false,false]);
  check(view,1);
  await press(view,'Previous Notes');
  check(view);
  assert.deepEqual(checked(view),[false,false]);
  await press(view,'Next Notes');
  assert.deepEqual(checked(view),[true,false]);
  await press(view,'Clear selection');
  assert.deepEqual(checked(view),[false,false]);
  assert.equal(button(view,'Copy').props.disabled,true);
});

test('all matching selects only available rows and operation eligibility is explicit',async()=>{
  let received;
  const view=render({selectable:r=>r.id!=='a',operations:[basic,
    {id:'save',label:'Save',eligible:r=>r.id!=='d',run:items=>{received=items;}}]});
  assert.equal(inputs(view)[1].props.disabled,true);
  await press(view,'Select all 3 matching rows');
  assert.deepEqual(checked(view),[false,true]);
  assert.equal(inputs(view)[0].props.checked,true);
  await press(view,'Copy');
  assert.match(text(view),/Copied\./);
  assert.deepEqual(checked(view),[false,true]);
  await press(view,'Save (2 of 3)');
  assert.deepEqual(received,[rows[1],rows[2]]);
  assert.deepEqual(checked(view),[false,false]);
  await press(view,'Next Notes');
  assert.deepEqual(checked(view),[false,true]);
  assert.equal(button(view,'Save (0 of 1)').props.disabled,true);
});

test('sort, filtering, permission changes and new scopes cannot resurrect old selections',async()=>{
  const view=render();
  check(view,1);
  update(view,{rows:[...rows].reverse()});
  assert.deepEqual(checked(view),[false,false]);
  await press(view,'Next Notes');
  assert.deepEqual(checked(view),[false,true]);
  update(view,{rows:[rows[1]]});
  assert.deepEqual(checked(view),[false]);
  update(view,{});
  assert.deepEqual(checked(view),[false,false]);
  check(view);
  update(view,{selectable:row=>row.id!=='a'});
  update(view,{});
  assert.deepEqual(checked(view),[false,true]);
  update(view,{key:'new-owner'});
  assert.deepEqual(checked(view),[false,false]);
});

test('invalid identities cannot cause ambiguous submissions',()=>{
  for (const extra of [{rows:[rows[0],rows[0]]},{rows:[{id:''}]},{operations:[basic,basic]}]) {
    const view=render(extra);
    assert.match(view.root.findByProps({role:'alert'}).children.join(''),/unique ID/);
    assert.equal(inputs(view).length,0);
    assert.equal(buttons(view).length,0);
  }
});

test('review, cancel and confirmed writes use exactly the reviewed eligible rows',async()=>{
  const calls=[];
  const save={id:'save',label:'Save',review:items=>h('p',null,items.map(item=>item.id).join(',')),
    run:items=>{calls.push(items);}};
  const options = {operations:[save]};
  const view=render(options);
  check(view);
  await press(view,'Save');
  assert.match(text(view),/a,b/);
  assert.ok(inputs(view).every(c=>c.props.disabled));
  assert.equal(button(view,'Next Notes').props.disabled,true);
  await press(view,'Cancel');
  assert.equal(calls.length,0);
  await press(view,'Save');
  update(view,{...options,rows:[{...rows[0],revision:2},...rows.slice(1)]});
  assert.equal(button(view,'Confirm Save'),undefined);
  assert.match(text(view),/Review the rows again/);
  await press(view,'Save');
  await press(view,'Confirm Save');
  assert.deepEqual(calls,[[{id:'a',revision:2},rows[1]]]);
  assert.deepEqual(checked(view),[false,false]);
});

test('pending work disables controls, resists repeat clicks and retains failures for retry',async()=>{
  let resolve;
  let calls=0;
  const op={id:'save',label:'Save',run:async()=>{
    calls++;
    return new Promise(done=>{resolve=done;});
  }};
  const view=render({operations:[op]});
  check(view);
  const submit=button(view,'Save').props.onClick;
  let task;
  act(()=>{task=submit(); void submit();});
  assert.equal(calls,1);
  assert.equal(view.root.findByType('table').props['aria-busy'],true);
  assert.ok([...inputs(view),...buttons(view)].every(c=>c.props.disabled));
  await act(async()=>{resolve({failedIds:['b']});await task;});
  assert.deepEqual(checked(view),[false,true]);
  assert.equal(view.root.findByProps({role:'alert'}).children[0],'1 completed, 1 failed.');
  assert.equal(button(view,'Save').props.disabled,false);
});

test('unexpected failures retain the selection and keep exception text private',async()=>{
  for (const run of [()=>{throw Error('secret');},async()=>({failedIds:['secret']})]) {
    const view=render({operations:[{...basic,run}]});
    check(view);
    await press(view,'Copy');
    assert.deepEqual(checked(view),[true,true]);
    assert.match(text(view),/Could not verify/);
    assert.doesNotMatch(text(view),/secret/);
  }
});

test('changing scopes aborts a pending operation and ignores its late result',async()=>{
  let signal,resolve,task;
  const view=render({operations:[{...basic,run:(_,s)=>{
    signal=s;
    return new Promise(done=>{resolve=done;});
  }}]});
  check(view);
  act(()=>{task=button(view,'Copy').props.onClick();});
  update(view,{key:'other',busy:true});
  assert.equal(signal.aborted,true);
  assert.ok([...inputs(view),...buttons(view)].every(c=>c.props.disabled));
  await act(async()=>{resolve({message:'private result'});await task;});
  assert.doesNotMatch(text(view),/private result/);
});
