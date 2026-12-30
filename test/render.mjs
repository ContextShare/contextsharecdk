import assert from 'node:assert/strict';
import renderer from 'react-test-renderer';

export {createElement as h} from 'react';
export const {act, create} = renderer;
export const json = view => JSON.stringify(view.toJSON());
export const buttons = view => view.root.findAllByType('button');
export const button = (view, name) => buttons(view).find(b =>
  b.props['aria-label'] === name || b.children.join('') === name);

export function press(view, name) {
  const control = button(view, name);
  assert.ok(control && !control.props.disabled, 'enabled ' + name);
  return act(async () => control.props.onClick());
}

export async function mount(element, options) {
  let view;
  await act(async () => { view = create(element, options); });
  return view;
}
