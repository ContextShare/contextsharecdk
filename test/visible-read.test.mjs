import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createElement as h } from 'react';
import renderer from 'react-test-renderer';
import cdk from '../dist/index.js';

const { act, create } = renderer;

function panel(t, { hidden = false, scope = 'a/1', ...options } = {}) {
  const reads = [], renders = [], timers = new Map();
  const doc = Object.assign(new EventTarget(), { hidden });
  const win = Object.assign(new EventTarget(), {
    setTimeout(run, ms) { const id = Symbol(); timers.set(id, {run, ms}); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  let view;
  const close = () => { act(() => { view?.unmount(); view = undefined; }); };
  const restore = [];
  t.after(() => {
    close();
    for (const reset of restore) reset();
  });
  for (const [key, value] of Object.entries({ window: win, document: doc })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    restore.push(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const user = { id: 1 };
  function Panel({ scope, tag }) {
    const { data, loading, failed, refresh } = cdk.useVisibleRead(scope, signal => {
      const reader = user.id;
      return new Promise((resolve, reject) => reads.push({
        scope, signal, tag, reject,
        finish(data, current = () => reader === user.id) { resolve({data, current}); },
      }));
    }, options);
    const text = loading ? 'Loading' : failed ? 'Failed' : data;
    renders.push(text);
    return h('button', {onClick: refresh}, text);
  }
  act(() => { view = create(h(Panel, {scope})); });
  const target = name => name === 'visibilitychange' ? doc : win;
  const event = (name, props) => act(() => {
    target(name).dispatchEvent(Object.assign(new Event(name), props));
  });
  return {
    reads, renders, timers, user, close, event,
    listeners: name => getEventListeners(target(name), name).length,
    text: () => view.root.findByType('button').children.join(''),
    update: (scope, tag) => act(() => { view.update(h(Panel, {scope, tag})); }),
    hide(value) { doc.hidden = value; event('visibilitychange'); },
    refresh: () => act(() => { view.root.findByType('button').props.onClick(); }),
  };
}

test('null removes listeners, pending work and data even when the same panel reopens', async t => {
  const p = panel(t, {scope: null, timeoutMs: 1000, refreshOnFocus: true});
  function idle() {
    p.refresh();
    assert.equal(p.text(), '');
    assert.equal(p.timers.size, 0);
    for (const name of ['visibilitychange', 'pagehide', 'pageshow', 'storage', 'focus']) {
      assert.equal(p.listeners(name), 0);
    }
  }
  idle();
  assert.equal(p.reads.length, 0);
  p.update('a');
  await act(async () => { p.reads[0].finish('Private'); });
  assert.equal(p.text(), 'Private');
  p.update(null);
  idle();
  p.renders.length = 0;
  p.update('a');
  assert.equal(p.renders[0], 'Loading');
  p.update(null);
  assert.ok(p.reads[1].signal.aborted);
  await act(async () => { p.reads[1].finish('Late'); });
  idle();
  assert.equal(p.reads.length, 2);
});

test('initial pageshow preserves a read and a restored page uses the latest enabled scope', async t => {
  const p = panel(t);
  p.event('pageshow');
  assert.equal(p.reads.length, 1);
  await act(async () => { p.reads[0].finish('Ready'); });
  p.event('pageshow');
  assert.equal(p.text(), 'Ready');
  p.event('pageshow', {persisted: true});
  assert.equal(p.text(), 'Loading');
  p.event('pagehide');
  p.update(null);
  p.event('pageshow', {persisted: true});
  p.update('b');
  assert.deepEqual(p.reads.map(r => r.scope), ['a/1', 'a/1', 'b']);
});

test('a new page is empty before effects run and late replies cannot replace a new task', async t => {
  const p = panel(t);
  await act(async () => { p.reads[0].finish('First page'); });
  p.update('a/1', 'updated');
  assert.equal(p.text(), 'First page');
  assert.equal(p.reads.length, 1);
  p.renders.length = 0;
  p.update('a/2');
  assert.equal(p.renders[0], 'Loading');
  p.update('b/1');
  assert.ok(p.reads[1].signal.aborted);
  assert.deepEqual(p.reads.map(r => r.scope), ['a/1', 'a/2', 'b/1']);
  await act(async () => { p.reads[2].finish('New task'); p.reads[1].finish('Old task'); });
  assert.equal(p.text(), 'New task');
  assert.ok(!p.renders.includes('Old task'));
  p.update('b/1', 'updated');
  p.refresh();
  assert.equal(p.text(), 'Loading');
  assert.equal(p.reads[3].tag, 'updated');
});

test('only a different review object restarts a read of the same session', async t => {
  const scope = {session: 'a'};
  const p = panel(t, {scope});
  await act(async () => { p.reads[0].finish('First revision'); });
  p.update(scope);
  assert.equal(p.text(), 'First revision');
  p.update({...scope});
  assert.equal(p.text(), 'Loading');
  assert.equal(p.reads.length, 2);
});

test('a changed or unreadable identity suppresses both incoming and displayed private data', async t => {
  const p = panel(t);
  p.user.id++;
  await act(async () => { p.reads[0].finish('Wrong reader'); });
  assert.equal(p.text(), 'Failed');
  p.user.id--;
  p.update('a/1');
  assert.equal(p.text(), 'Failed');
  p.event('storage');
  await act(async () => { p.reads[1].finish('Reviewed'); });
  assert.equal(p.text(), 'Reviewed');
  p.user.id++;
  p.update('a/1');
  assert.equal(p.text(), 'Failed');
  p.refresh();
  await act(async () => { p.reads[2].finish('Blocked', () => { throw Error('Unavailable'); }); });
  assert.equal(p.text(), 'Failed');
  assert.ok(!p.renders.includes('Wrong reader') && !p.renders.includes('Blocked'));
});

test('hidden and suspended panels have no reads or timers, and unmount removes listeners', async t => {
  const p = panel(t, {hidden: true, timeoutMs: 15000, refreshOnFocus: true});
  p.event('focus');
  p.event('storage');
  assert.equal(p.reads.length, 0);
  assert.equal(p.timers.size, 0);
  p.hide(false);
  assert.equal(p.timers.size, 1);
  p.hide(true);
  assert.ok(p.reads[0].signal.aborted);
  assert.equal(p.timers.size, 0);
  await act(async () => { p.reads[0].reject(Error('cancelled')); });
  assert.equal(p.text(), 'Loading');
  p.hide(false);
  await act(async () => { p.reads[1].finish('Private'); });
  assert.equal(p.text(), 'Private');
  assert.equal(p.timers.size, 0);
  p.event('pagehide');
  p.update('b/1');
  p.event('storage');
  assert.equal(p.text(), 'Loading');
  assert.equal(p.reads.length, 2);
  assert.equal(p.timers.size, 0);
  p.event('pageshow');
  assert.equal(p.reads[2].scope, 'b/1');
  p.event('focus');
  assert.ok(p.reads[2].signal.aborted);
  p.close();
  assert.ok(p.reads[3].signal.aborted);
  for (const name of ['pageshow', 'storage', 'focus', 'visibilitychange']) p.event(name);
  assert.equal(p.reads.length, 4);
  assert.equal(p.timers.size, 0);
});

test('only the active request can time out or fail, and retry starts a fresh read', async t => {
  const p = panel(t, {timeoutMs: 9000});
  p.event('focus');
  assert.equal(p.reads.length, 1);
  p.refresh();
  assert.ok(p.reads[0].signal.aborted);
  await act(async () => { p.reads[0].reject(Error('old failure')); });
  assert.equal(p.text(), 'Loading');
  assert.equal(p.timers.size, 1);
  const [timer] = p.timers.values();
  assert.equal(timer.ms, 9000);
  act(() => { timer.run(); });
  assert.ok(p.reads[1].signal.aborted);
  assert.equal(p.text(), 'Failed');
  assert.equal(p.timers.size, 0);
  p.refresh();
  await act(async () => { p.reads[1].finish('Late'); p.reads[2].reject(Error('private server details')); });
  assert.equal(p.text(), 'Failed');
  p.refresh();
  await act(async () => { p.reads[3].finish('Recovered'); });
  assert.equal(p.text(), 'Recovered');
  assert.equal(p.timers.size, 0);
});
