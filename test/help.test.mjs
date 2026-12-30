import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import renderer from 'react-test-renderer';
import cdk from '../dist/index.js';

const { act, create } = renderer;
const { createElement: h } = React;

test('help shares one accessible preview across inline and portal triggers, with independent mode actions', t => {
  const win = Object.assign(new EventTarget(), {innerHeight: 300, clearTimeout, setTimeout});
  const doc = Object.assign(new EventTarget(), {documentElement: {clientWidth: 320}});
  for (const [name, value] of Object.entries({window: win, document: doc})) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
  const anchor = {closest: () => null, getBoundingClientRect: () =>
    ({top: 260, bottom: 280, left: 290, right: 310, width: 20, height: 20})};
  let overlays = 0, scroll = 0, choices = 0, view;
  const panel = {style: {}, offsetWidth: 200, offsetHeight: 100, clientHeight: 100, scrollHeight: 180,
    matches: () => false, showPopover() { overlays++; }, scrollBy(x, y) { scroll += y; }};
  const portal = content => h('aside', null, content);
  const help = (name, props) => h(cdk.HelpTip, {name, trigger: name, className: '', panelClassName: '', ...props}, name + ' hint');
  act(() => {
    view = create(h('main', null, help('Core'), help('Source', {portal}),
      help('Mode', {portal, mode: {selected: false, choose() { choices++; }}})),
    {createNodeMock: element => element.type === 'button' ? anchor : panel});
  });
  const [core, source, mode] = view.root.findAllByType('button');
  const tips = () => view.root.findAllByProps({role: 'tooltip'});
  assert.equal(tips().length, 0);
  act(() => core.props.onFocus());
  assert.equal(overlays, 1);
  assert.equal(panel.popover, 'manual');
  assert.equal(panel.style.left, '112px');
  assert.equal(panel.style.top, '156px');
  assert.equal(core.props['aria-describedby'], tips()[0].props.id);
  act(() => core.props.onKeyDown({key: 'PageDown', preventDefault() {}}));
  assert.equal(scroll, 80);
  act(() => source.props.onPointerEnter({pointerType: 'mouse'}));
  assert.equal(tips().length, 1);
  assert.equal(core.props['aria-describedby'], undefined);
  assert.equal(view.root.findByType('aside').findByProps({role: 'tooltip'}).props.id, source.props['aria-describedby']);
  assert.equal(overlays, 1);
  const escape = () => win.dispatchEvent(Object.assign(new Event('keydown', {cancelable: true}), {key: 'Escape'}));
  act(() => { assert.equal(escape(), false); });
  assert.equal(tips().length, 0);
  assert.equal(escape(), true);
  act(() => source.props.onFocus());
  act(() => source.props.onClick());
  assert.equal(tips().length, 1);
  act(() => source.props.onClick());
  assert.equal(tips().length, 0);
  act(() => mode.props.onFocus());
  assert.equal(mode.props['aria-pressed'], false);
  act(() => mode.props.onClick());
  assert.equal(choices, 1);
  assert.equal(tips().length, 0);
  act(() => view.unmount());
});
