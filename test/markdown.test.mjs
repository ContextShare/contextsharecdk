import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Markdown,lintMarkdown,markdownHeadings} from '../dist/markdown.js';
const render=(text,options={})=>renderToStaticMarkup(createElement(Markdown,{text,...options}));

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

test('builds an outline matching opt-in heading IDs and in-page links',()=>{
  const source='# **My** `project`!\n\n## Notes\n\n## Notes-1\n\n## Notes\n\n### 中文\n\n[Up](#my-project)';
  const outline=markdownHeadings(source);
  assert.deepEqual(outline,[
    {level:1,title:'My project!',id:'my-project'},
    {level:2,title:'Notes',id:'notes'},
    {level:2,title:'Notes-1',id:'notes-1'},
    {level:2,title:'Notes',id:'notes-2'},
    {level:3,title:'中文',id:'中文'},
  ]);
  assert.deepEqual(markdownHeadings('# **unfinished'),[]);
  const html=render(source,{headingIds:true});
  for (const {level,id} of outline) assert.match(html,new RegExp('<h'+level+' [^>]*id="'+id+'"'));
  assert.match(html,/href="#my-project"/);
  assert.doesNotMatch(html,/target="_blank"/);
  assert.doesNotMatch(render(source),/ id="/);
});

test('resolves repository paths while preserving fragments, absolute destinations and badge links',()=>{
  const baseUrl='https://example.org/project/blob/main/';
  const source='[Guide](docs/one.md#notes) [Home](https://other.example) [Top](#top)\n\n[![Deploy](https://example.org/pixel)](./deploy)';
  const html=render(source,{baseUrl});
  for (const href of [baseUrl+'docs/one.md#notes','https://other.example','#top',baseUrl+'deploy']) {
    assert.ok(html.includes('href="'+href+'"'),href);
  }
  assert.equal(html.match(/<a /g)?.length,4);
  assert.doesNotMatch(html,/pixel|<img/);
  assert.match(html,/>Deploy<\/a>/);
  assert.match(render(source),/href="docs\/one.md#notes"/);
  for (const value of ['javascript://script','https://user:private@example.org','//other.example']) {
    assert.doesNotMatch(render(source,{baseUrl:value}),/<a /);
  }
  assert.doesNotMatch(render('[Bad](javascript:alert(1))',{baseUrl}),/<a /);
});

test('folds soft breaks on request and keeps explicit line breaks',()=>{
  const source='one\ntwo  \nthree';
  assert.match(render(source),/one<br\/>two<br\/>three/);
  assert.match(render(source,{softBreaks:'space'}),/one two<br\/>three/);
});
