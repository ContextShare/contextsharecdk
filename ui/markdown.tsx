import { createElement, memo, type ReactNode } from 'react';
import MarkdownIt from 'markdown-it';

export type MarkdownProps = {
  text:string;
  className?:string;
  label?:string;
  baseUrl?:string;
  headingIds?:boolean;
  softBreaks?:'line'|'space';
};
export type MarkdownIssue = { reason:string; line?:number };
export type MarkdownHeading = { id:string; title:string; level:number };
const parser = new MarkdownIt({html:false, linkify:true, maxNesting:32});
type Tokens = ReturnType<typeof parser.parse>;

const safeLink = (url:string) => {
  if (!url || /[\u0000-\u0020\\\u007f]/.test(url) || url.startsWith('//')) return false;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) return true;
  try {
    const parsed=new URL(url);
    return ['https:','http:','mailto:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch { return false; }
};

// CommonMark intentionally accepts unfinished syntax as text. Look only
// at unconsumed characters, before escaped characters join adjacent runs.
parser.core.ruler.before('text_join','contextshare_lint',state=>{
  let count=0;
  for (const block of state.tokens) {
    if (state.env.issue) return;
    const line=(block.map?.[0] ?? 0)+1;
    if (block.type==='fence') {
      const lines=state.env.lines as string[];
      const end=block.map?.[1] ?? 0;
      // In quotes and lists an indented marker can follow a container prefix.
      const closing=(lines[end-1] ?? '').replace(/^(?:[ \t]*>)*[ \t]*/,'').trimEnd();
      if (end<=line || !closing.startsWith(block.markup) ||
          closing.split('').some(c=>c!==block.markup[0]) || block.content.split('\n').length-1>=end-line) {
        state.env.issue={line,reason:'Unclosed code fence'};
        return;
      }
    }
    if (block.type==='inline') {
      for (const part of block.children ?? []) {
        if (part.type==='link_open' || part.type==='image') {
          const url=part.attrGet(part.type==='image' ? 'src' : 'href') ?? '';
          if (!safeLink(String(url))) state.env.issue={line,reason:'Unsupported link destination'};
        }
        if (part.type!=='text') continue;
        const raw=part.content;
        if (raw.includes('`')) state.env.issue={line,reason:'Unclosed inline code'};
        else if (/\]\((?!\s*\))/.test(raw)) state.env.issue={line,reason:'Incomplete or unsupported link'};
        else if (/(?:^|[\s([{])(?:\*\*|__|~~)(?=[^\s*_~])|[^\s*_~](?:\*\*|__|~~)(?=$|[\s.,!?;:)\]}])/.test(raw)) {
          state.env.issue={line,reason:'Unmatched formatting marker'};
        }
        if (state.env.issue) return;
      }
    }
    count+=1+(block.children?.length ?? 0);
    if (count>16000) state.env.issue={reason:'Too many Markdown elements to preview'};
  }
});

function parse(text:string):{tokens:Tokens;issue?:undefined}|{issue:MarkdownIssue} {
  if (text.length>131072) return {issue:{reason:'Text exceeds the Markdown preview limit'}};
  try {
    const env:{lines:string[];issue?:MarkdownIssue}={lines:text.split(/\r\n?|\n/)};
    const tokens=parser.parse(text,env);
    return env.issue ? {issue:env.issue} : {tokens};
  } catch {
    return {issue:{reason:'Markdown could not be read'}};
  }
}

export function lintMarkdown(text:string):MarkdownIssue | null {
  return parse(text).issue ?? null;
}

function headings(tokens:Tokens):MarkdownHeading[] {
  const sections:MarkdownHeading[]=[];
  const used=new Map<string, number>();
  tokens.forEach((token,i)=>{
    if (token.type!=='heading_open') return;
    const title=(tokens[i+1]?.children ?? [])
      .map(part=>part.type.endsWith('break') ? ' ' : part.content).join('').trim();
    const base=title.toLowerCase().replace(/[^\p{L}\p{M}\p{N} _-]/gu,'').replace(/ /g,'-') || 'section';
    let id=base;
    let suffix=used.get(base) ?? 0;
    while (used.has(id)) id=base+'-'+(++suffix);
    used.set(base,suffix);
    used.set(id,0);
    sections.push({id,title,level:Number(token.tag.slice(1))});
  });
  return sections;
}

/** Build an outline from the same parsed headings and unique IDs as Markdown. */
export function markdownHeadings(text:string):MarkdownHeading[] {
  const parsed=parse(text);
  return 'tokens' in parsed ? headings(parsed.tokens) : [];
}

const formats:Record<string,string>={
  p:'my-1.5 first:mt-0 last:mb-0',h1:'mb-2 mt-3 text-xl font-semibold',h2:'mb-2 mt-3 text-lg font-semibold',
  h3:'mb-1 mt-3 text-base font-semibold',h4:'mt-2 font-semibold',h5:'mt-2 font-semibold',h6:'mt-2 font-semibold',
  ol:'my-1 list-decimal pl-6',ul:'my-1 list-disc pl-6',li:'my-0.5 pl-0.5',
  blockquote:'my-2 border-l-2 border-slate-400 pl-3 italic',strong:'font-semibold',em:'italic',s:'line-through',
  table:'w-max min-w-full border-collapse text-left text-sm',thead:'bg-slate-100 dark:bg-slate-800',tbody:'',tr:'',
  th:'border border-slate-300 px-2 py-1 font-medium dark:border-slate-600',td:'border border-slate-300 px-2 py-1 dark:border-slate-600',
  a:'text-sky-700 underline underline-offset-2 dark:text-sky-300',
};
const code='rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.93em] dark:bg-slate-800';
type RenderOptions=Pick<MarkdownProps,'headingIds'|'baseUrl'|'softBreaks'>;
function link(href:string,{baseUrl,headingIds}:RenderOptions) {
  if (headingIds && href.startsWith('#')) return {href,className:formats.a};
  if (baseUrl && !href.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    if (!/^https?:\/\//i.test(baseUrl) || !safeLink(baseUrl)) throw new Error('Invalid link base');
    href=new URL(href,baseUrl).href;
    if (!safeLink(href)) throw new Error('Invalid resolved link');
  }
  return {href,rel:'noopener noreferrer nofollow',target:'_blank',className:formats.a};
}

// Rendering is an allowlist of React nodes. No raw HTML, arbitrary attributes
// or remote image requests are accepted, including in private transcripts.
function render(tokens:Tokens,options:RenderOptions):ReactNode[] {
  let index=0;
  let section=0;
  const outline=options.headingIds ? headings(tokens) : [];
  function group(depth:number,inLink=false):ReactNode[] {
    if (depth>48) throw new Error('Markdown nesting');
    const children:ReactNode[]=[];
    while (index<tokens.length) {
      const token=tokens[index++];
      const {type,tag,content}=token;
      const key=index;
      if (token.nesting===-1) return children;
      if (token.nesting===1) {
        if (!Object.hasOwn(formats,tag)) throw new Error('Unknown format');
        const start=tag==='ol' ? token.attrGet('start') : null;
        const id=type==='heading_open' ? outline[section++]?.id : undefined;
        const props=tag==='a' ? link(String(token.attrGet('href')),options) :
          {className:formats[tag], id, ...(start ? {start:Number(start)} : {})};
        const content=group(depth+1,inLink || tag==='a');
        if (token.hidden) children.push(...content);
        else if (tag==='table') children.push(<div key={key} className="my-2 max-w-full overflow-x-auto" tabIndex={0}>
          <table className={formats.table}>{content}</table></div>);
        else children.push(createElement(tag,{key,...props},content));
      } else if (type==='inline') children.push(<span key={key}>{render(token.children ?? [],options)}</span>);
      else if (type==='text'||type==='text_special') children.push(content);
      else if (type==='softbreak' && options.softBreaks==='space') children.push(' ');
      else if (type==='softbreak'||type==='hardbreak') children.push(<br key={key}/>);
      else if (type==='hr') children.push(<hr key={key} className="my-3 border-slate-300 dark:border-slate-700"/>);
      else if (type==='code_inline') children.push(<code key={key} className={code}>{content}</code>);
      else if (type==='code_block'||type==='fence') children.push(<pre key={key} tabIndex={0}
        className="my-2 max-w-full overflow-x-auto whitespace-pre rounded-md bg-slate-100 p-3 text-[0.93em] dark:bg-slate-800"><code>{content}</code></pre>);
      else if (type==='image') children.push(inLink ? content||'View image' :
        <a key={key} {...link(String(token.attrGet('src')),options)}>{content||'View image'}</a>);
      else throw new Error('Unsupported Markdown');
    }
    return children;
  }
  return group(0);
}

export const Markdown = memo(function Markdown({text,className='',label,...options}:MarkdownProps) {
  const result=parse(text);
  let issue=result.issue;
  const styles='min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere] '+className;
  if ('tokens' in result) {
    try {
      return <div aria-label={label} className={styles} data-markdown="rendered">{render(result.tokens,options)}</div>;
    } catch {
      issue={reason:'Unsupported Markdown structure'};
    }
  }
  return <div aria-label={label} className={styles} data-markdown="plain">
    <p role="status" className="mb-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
      Markdown warning{issue?.line ? ' on line '+issue.line : ''}. {issue?.reason}. Showing plain text.
    </p>
    <div className="whitespace-pre-wrap">{text}</div>
  </div>;
});
