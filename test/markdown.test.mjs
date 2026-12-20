import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Markdown,lintMarkdown} from '../dist/markdown.js';
const render=text=>renderToStaticMarkup(createElement(Markdown,{text}));

test('formats valid responses and rule sections with no raw HTML or tracking pixels',()=>{
  const source='# Step\n\n**Ready** *now* ~~old~~\n\n1. read\n2. write\n\n| a | b |\n|---|---|\n| x | y |\n\n[Docs](https://example.org/guide)\n\n![diagram](https://example.org/pixel)\n\n<img src=x onerror=alert(1)>';
  const html=render(source);
  assert.equal(lintMarkdown(source),null);
  for (const tag of ['h1','strong','em','s','ol','table','tr','td','a']) assert.match(html,new RegExp('<'+tag+'[ >]'));
  assert.match(html,/rel="noopener noreferrer nofollow"/);
  assert.doesNotMatch(html,/<img|<script/);
  assert.match(html,/&lt;img/);
});
test('keeps code and literal punctuation out of the prose lint',()=>{
  for (const source of ['```js\nx ** y <script> `str`\n```','~~~\na\n~~~~','> ```\n> **hi\n> ```','`[missing](`','2 * 3 ** 4','a__b__c',String.raw`\*\*literal\*\*`,'🌱 \n\n中文 **正文**']) {
    assert.equal(lintMarkdown(source),null,source);
    assert.match(render(source),/data-markdown="rendered"/);
  }
});
test('warns once, displays the full source and renders no partial links on lint failure',()=>{
  for (const source of ['```js\nbad()','### Step\n\n**unfinished','body `inline','[link](https://example.org','[bad](javascript:alert(1))','[bad](file:///etc/passwd)','[bad](data:text/html,bad)','[bad](//other.test)','[bad](https://token@example.org/)']) {
    const output=render(source);
    assert.ok(lintMarkdown(source),source);
    assert.equal(output.match(/role="status"/g)?.length,1);
    assert.ok(output.includes(source));
    assert.doesNotMatch(output,/<a |<code|<strong/);
  }
  assert.equal(lintMarkdown('First\n\n**unfinished')?.line,3);
});
test('bounds work and preserves the source when the preview is too large',()=>{
  const large='x'.repeat(131073);
  assert.ok(lintMarkdown(large));
  assert.ok(render(large).includes(large));
});
