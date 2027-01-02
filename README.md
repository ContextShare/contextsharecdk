# ContextShare CDK

The shared source for the ContextShare app and its five optional components.
Each consumer pins one commit as the `lib/` Git submodule. The UI is React
and Tailwind source. The package checks are independent of React.

## Markdown for assistant messages and Rules

Import `Markdown` and `lintMarkdown` from `@cdk/markdown`. The host must
install the same `markdown-it` version pinned here. Pass the unchanged source
in `text`. Optional `label` and `className` props apply to the container.
The renderer supports lists, tables, code, quotes and links. It escapes raw
HTML and replaces remote images with links to avoid background requests.
Unfinished code spans or fences, broken links, unmatched strong formatting
and unsupported destinations show a warning with the source line when
available. The entire original text remains available as plain text.
The preview also falls back above 128 Ki characters or 16,000 elements.
Use the original string for editing, copying, export and persistence.

For a standalone document such as a repository README, use `headingIds`
to generate unique heading anchors and open fragment links in place.
`markdownHeadings(text)` returns the same `{ id, title, level }` entries
for a table of contents, or an empty array if lint fails. Leave `headingIds`
off for pages with multiple independent messages. Pass an absolute HTTP(S)
`baseUrl` ending in a slash to resolve relative paths against a directory.
`softBreaks="space"` joins wrapped source lines while preserving hard breaks.
The default preserves line breaks in transcripts. A linked badge displays
its alternative text as a single link without fetching the image.

```tsx
import { Markdown, markdownHeadings } from '@cdk/markdown';

export function Readme({text}: {text: string}) {
  const sections = markdownHeadings(text).filter(item => item.level === 2);
  return <>
    <nav aria-label="Contents">
      {sections.map(item => <a key={item.id} href={'#' + item.id}>{item.title}</a>)}
    </nav>
    <Markdown text={text} headingIds softBreaks="space"
      baseUrl="https://github.com/ContextShare/contextshare/blob/main/" />
  </>;
}
```

## Use the components

From a consumer checkout, run `git submodule update --init --checkout -- lib`.
Include `./lib/ui/**/*.{ts,tsx}` in Tailwind's content list. Resolve imports
from the host's React installation and configure its bundler to compile
TypeScript. Develop the CDK in a separate checkout to avoid a second copy of
React in a consuming app.

```tsx
import { Pager, Table, Widget, lazyComponent, styles } from './lib/ui';

const Detail = lazyComponent('details', () => import('./detail').then(m => m.Detail));

export function Overview({ page, change, total, rows }: {
  page: number;
  change: (page: number) => void;
  total: number;
  rows: { id: string; title: string }[];
}) {
  return <section className={styles.panel}>
    <Table label="Tasks" columns={[{key: 'title', header: 'Title'}]}>
      {rows.map(row => <tr key={row.id}><td>{row.title}</td></tr>)}
    </Table>
    <Pager label="tasks" page={page} limit={20} total={total} change={change} />
    <Widget title="Details"><Detail /></Widget>
  </section>;
}
```

- `Table` renders accessible column headers, optional sorting state, busy
  state and a caption. Supply keyed rows for custom cells and links.
- `Pager` uses one-based page numbers. Pass either `limit` and `total` or
  `hasMore` for unknown totals. Set `compact={false}` for text buttons.
  Set `previousText` and `nextText` to supply complete names such as
  “Newer” and “Older” for both text and icon buttons.
  Use `edges` with counted pages to add first and last controls.
  Below 1024 px, default pager buttons measure at least 44 × 44 px.
  `buttonClassName` replaces the default styles. Include `styles.touchTarget`
  in your custom classes to keep the same minimum size.
  For a cursor API, spread `cursorPages(cursors, next, setCursors)` into
  `Pager`. Start with an empty array and reset it on a scope change.
  Repeated opaque cursors and offsets that do not advance stop paging.
- `HelpTip` opens on hover or focus. Tap to pin it, tap again to dismiss
  it, or press Escape. Use the arrow or page keys to scroll a long tip.
  Pass a portal renderer when help must sit outside selectable content.
- `formatBytes(bytes, maximumFractionDigits = 1)` from `@cdk/format` shows
  a localized binary size from B through PiB. Handle missing values in
  the caller and keep the original count for comparisons and exports.
- `Widget` mounts its children on expansion and unmounts on collapse.
  Define `lazyComponent` at module scope to defer the import until first
  mount, reuse the code and retry a failed load. Keep authorization,
  cancellation and response state in the feature component.
- `styles` includes surfaces, controls, focus rings and light/dark colors.
  Hosts supply their theme. No account state, global CSS or API client is
  included.

## Sorting and resizing tables

For narrow screens, use `useCards()` from `@cdk/touch-card` to switch at
the same 1024 px breakpoint as the table. Render a single copy of each
action. A narrow drawer can select cards at any viewport width. For views
that keep the same markup, `touchCard`, `touchHeading` and `touchTarget`
apply below that breakpoint. `TouchDetail` opens a native disclosure with
a label, a value and space for the calculation or linked evidence.

Use `sortControls` from `@cdk/sort` for server-sorted lists. Supply the
available labels, current value and a change handler. Spread
`sorting.column(key, label, help)` into the corresponding table column and
render `sorting.select(label)` for small screens. A fixed ranking shows
the active header with its direction. For reversible ordering, pass
`order` and render `sorting.direction()`. Set `ascending` for fields such
as a name. Reset the result page in the handler and pass `busy` while
waiting for the server. Resizing and opening help leave the order alone.

`Table` and `BulkTable` support column resizing by default. Drag a desktop
header separator or focus it and use the left and right arrow keys for
8-pixel steps. Double-click or press Home to reset that column. Sorting,
selection and help buttons remain separate. The selection checkbox in
`BulkTable` has a fixed width.

Leave column sizes unset to preserve the browser’s natural layout. To
set widths, supply `initial` and `min` in pixels. The last visible column
fills the remaining width and has no resize handle at its outer edge.
Drag the divider to its left to change the space available. A narrow
layout respects minimum widths and scrolls when the columns cannot fit.
Give a JSX header a short `label` for its separator.
Pass `resizable={false}` to the table or set `resizable: false` on a column
to disable resizing. Use `resizeAt="xl"` if the desktop header starts at
that breakpoint instead of the default `lg`. Narrow screens keep the
original layout. Use `scrollContainer="parent"` on a table inside an
existing scrolling region to keep the header sticky.

Supply a stable `storageKey` to persist widths by column key in local storage.
Without that prop, or when storage is blocked, changes stay in memory.
Pass only the visible columns in display order. If a column becomes last,
its saved width stays available for when it moves back inside the table.
For related grids that share widths, call `useColumnWidths(storageKey,
columns, spacing)` once. Pass the returned `container` ref to the outer
element, render tracks from `widths`, use `total` for their combined width
including spacing, and render `handle(index, label)` in each positioned
header. The hook accepts tracks with `key`, `initial` and `min` values.

## Selection and bulk operations

`BulkTable<T>` combines `Table` and `Pager` for a complete filtered list.
Pass an empty `operations` array for a read-only list. Removing all operations
clears the selection and pending review while retaining the page and widths.
The header checkbox toggles selectable rows on the current page. **Select
all matching rows** includes the other pages. **Clear selection** clears
every page. Rows keep their selection by ID when sorted and lose it when
removed or disabled. Only one page of cells mounts at a time.

For a list with a different layout, use `SelectionCheckbox` from
`@cdk/bulk-table`. Pass `mixed` for partial selection, `showLabel` to
display the label and `disabled` while a selection change is pending.

Each operation supplies a label, an optional eligibility check and a handler.
Use `review` for actions that need a preview and confirmation. The table shows
how many selected rows qualify and passes only those rows to the handler.

```tsx
import { BulkTable, type BulkOperation, type BulkResult } from './lib/ui';

type Note = { id: string; title: string; canArchive: boolean };
function NotesTable({scope, notes, archive}: {
  scope: string;
  notes: Note[];
  archive: (notes: readonly Note[], signal: AbortSignal) => Promise<BulkResult>;
}) {
  const operations: BulkOperation<Note>[] = [
    {
      id: 'copy', label: 'Copy IDs',
      async run(rows) {
        await navigator.clipboard.writeText(rows.map(row => row.id).join('\n'));
        return {keepSelection: true, message: 'Copied the selected IDs.'};
      },
    },
    {
      id: 'archive', label: 'Archive', eligible: row => row.canArchive,
      review: rows => <ul>{rows.map(row => <li key={row.id}>{row.title}</li>)}</ul>,
      run: archive,
    },
  ];
  return <BulkTable key={scope} label="Notes" rows={notes} pageSize={20}
    rowId={row => row.id} rowLabel={row => row.title + ' ' + row.id}
    columns={[{key: 'title', header: 'Title'}]}
    renderCells={row => <th scope="row">{row.title}</th>}
    operations={operations} />;
}
```

- Pass all matching rows with unique, stable IDs. Give the table a different
  React `key` for each account or list scope. Use `selectable` to exclude rows
  from every operation. Supply a nonempty, unique ID for each operation.
- `renderCells(row, selected, locked)` returns the cells after the checkbox.
  Disable custom row actions while `locked` is true. Use `className` for the
  table and `wrapperClassName` for the height of the scroll region.
- Treat rows as immutable. A change to the reviewed rows or their eligibility
  cancels confirmation. Check current access and revisions on the server.
- `run(rows, signal)` may be synchronous or asynchronous. Forward the abort
  signal to stop outstanding requests on unmount. A successful operation
  clears its rows unless it returns `{keepSelection: true}`. For partial
  success return `{failedIds: [...], message: '...'}`. Failed and skipped
  rows stay selected for review. Include only user-safe text in `message`.
  If the result is unknown, throw. The table preserves the selection and
  hides exception details.

## Version history

Use `HistoryPopup<T, D>` at the end of an item. Each consumer supplies
its own authorized page reader, row summary, preview and mutation handlers.
The lower-right backup button opens a modal with a theme-aware 50% backdrop.
Scroll down to older versions or up to newer versions. The arrows, timeline
and keyboard work on the same selection. Hover or focus a timeline tick to
preview its timestamp at the lower left, even while a version loads.
The popup loads more metadata as you reach the last
sheet and renders only the selected body. Cancel closes without a write.

```tsx
import { HistoryPopup, pageHistory } from './lib/ui';

type Snapshot = { id: string; text: string; savedAt: string };
function Notes({id, versions, edit}: {
  id: string;
  versions: Snapshot[];
  edit: (value: Snapshot) => void;
}) {
  return <HistoryPopup<Snapshot> title="Notes history" dateTime={row => row.savedAt}
    historyKey={id + '/' + versions[0]?.id}
    loadPage={async before => pageHistory(versions, before)}
    getId={row => row.id} isCurrent={row => row === versions[0]}
    summary={row => 'Version ' + row.id}
    preview={row => <pre>{row.text}</pre>} onEdit={edit} />;
}
```

Use `pageHistory` for an immutable local array. Remote readers receive the
previous response's opaque `next` cursor and an abort signal. Return
`{ items, next: null }` for the last page. Forward the signal to fetch.
For metadata-only rows, provide `loadRevision(item, signal)` to retrieve
the selected body. Requests stop on close or after 30 seconds.
Use `HistoryButton` and `HistoryDialog` for a controlled flow when the
parent needs to validate a scope before opening. The original
`VersionHistory` is available to older consumers.

Change `historyKey` when switching documents, identities or reviewed heads.
Use a non-secret identifier. Unmount the view on sign-out. Missing edit or
restore handlers leave the view read-only. A current revision cannot be
restored. For a direct write supply `confirmRestore`. Otherwise open an
explicit review form. The server must check access and the reviewed head,
then append a revision in one transaction. Throw `HistoryConflictError`
only with a message safe for the viewer. Other exceptions remain private.

## Private panel data

Import `useVisibleRead` from `@cdk/visible-read`. Pass a key for the resource
and page, a loader accepting an abort signal, and optional `timeoutMs` or
`refreshOnFocus`. The key can be a string or a memoized object, which is
compared by identity. Keep secrets out of the key. Pass `null` to disable a
panel and release its data, listeners, requests and timers. While disabled,
`loading` and `failed` are false and `refresh()` does nothing.
Return `{ data, current }` after checking the response and its scope.
The `current()` callback must verify that the original reader still has
the same identity. Each panel owns its authentication policy and messages.
The hook cancels hidden or superseded reads and exposes `data`, `loading`,
`failed` and `refresh`. Restoring the page reloads the current scope.
The initial `pageshow` event preserves a read started at mount.

## Verify changes

Push a reviewed pin to the ContextShare host. Its Jenkins worker runs the
CDK checks under Node 22, including server-rendered semantics, paging,
cross-page selection, partial failures, deferred imports and private reads.
Keep all builds and tests on Jenkins.

The core and each optional package initialize the pinned checkout before
building. Jenkins runs `bash lib/ci/check-pin.sh` after checkout.
Component repositories invoke `bash lib/ci/verify-component.sh <id>` through
their own `ci/verify.sh`. The verifier checks the repository identity and
Git revision, tests offline in a pinned Docker image and checks the npm
archive before publication. Each package keeps its own public contract.
The UI and build tools stay outside those server archives.

After archiving the package, each Jenkinsfile calls
`bash lib/ci/publish-component.sh <id>` with its fixed package ID. The
publisher rechecks the CDK pin, job, main revision and checksums before
publishing to the per-commit directory.

To adopt a reviewed update, fetch the CDK and check out the chosen commit
in `lib/`, commit the changed gitlink in each consumer and verify the
Jenkins run triggered by its push. CI always uses that commit.
