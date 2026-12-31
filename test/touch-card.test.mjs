import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, h, mount } from './render.mjs';
import cdk from '../dist/index.js';

const { TouchDetail, touchCard, touchHeading, touchTarget, useCards } = cdk;

test('the breakpoint has one live listener and stable server markup', async t => {
  function Layout() { return useCards() ? 'Cards' : 'Table'; }
  assert.equal(renderToStaticMarkup(h(Layout)), 'Table');
  const changes = new EventTarget();
  changes.matches = false;
  const previous = globalThis.window;
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
  globalThis.window = { matchMedia(query) { assert.equal(query,'(min-width: 1024px)'); return changes; } };
  const view = await mount(h(Layout));
  assert.equal(view.toJSON(), 'Cards');
  changes.matches = true;
  act(() => { changes.dispatchEvent(new Event('change')); });
  assert.equal(view.toJSON(), 'Table');
  act(() => view.unmount());
});

test('touch details keep the label and value in a native keyboard disclosure', () => {
  const html = renderToStaticMarkup(h(TouchDetail, {label:'Input', value:h('b',null,'1,840'), className:'metric'},
    h('a',{href:'#usage'},'680 cached')));
  assert.match(html, /^<details class="[^"]*metric"><summary /);
  assert.match(html, /min-h-11.*focus-visible:outline/);
  assert.match(html, /Input <span aria-hidden="true"[^>]*>i<\/span>/);
  assert.match(html, /text-right[^>]*><b>1,840<\/b><\/span><\/summary>/);
  assert.match(html, /<\/summary><div [^>]*><a href="#usage">680 cached<\/a>/);
  assert.doesNotMatch(html, / name=| open=|tabindex=|aria-expanded=|<button/);
});

test('grouping is opt-in and mobile styles leave desktop layouts alone', () => {
  const html = renderToStaticMarkup(h(TouchDetail, {name:'notes',label:'Status',value:'In progress'},'Details'));
  assert.match(html, /<details [^>]*name="notes"/);
  assert.match(html, />In progress<\/span>/);
  for (const styles of [touchCard,touchHeading,touchTarget]) {
    for (const token of styles.split(' ')) assert.match(token,/^max-lg:/);
  }
  assert.match(touchTarget,/min-h-11.*min-w-11/);
  assert.match(touchHeading,/overflow-wrap:anywhere/);
});
