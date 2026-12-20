# ContextShare CDK

The shared source for the ContextShare app and its five optional components.
Each consumer pins one commit as the `lib/` Git submodule. The UI is React
and Tailwind source. The package checks are independent of React.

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
- `Widget` mounts its children on expansion and unmounts on collapse.
  Define `lazyComponent` at module scope to defer the import until first
  mount, reuse the code and retry a failed load. Keep authorization,
  cancellation and response state in the feature component.
- `styles` includes surfaces, controls, focus rings and light/dark colors.
  Hosts supply their theme. No account state, global CSS or API client is
  included.

## Version history

Use `VersionHistory<T, D>` for a newest-first history. Each consumer supplies
its own authorized page reader, row summary, preview and mutation handlers.
The component handles paging, cancellation, loading and retry, keyboard
disclosures, the current badge and duplicate-click protection.

```tsx
import { VersionHistory, pageHistory } from './lib/ui';

type Snapshot = { id: string; text: string };
function Notes({id, versions, edit}: {
  id: string;
  versions: Snapshot[];
  edit: (value: Snapshot) => void;
}) {
  return <VersionHistory<Snapshot> title="Notes history"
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
the body on expansion. Requests stop on close or after 30 seconds.
Set `expanded` inside an existing labelled dialog.

Change `historyKey` when switching documents, identities or reviewed heads.
Use a non-secret identifier. Unmount the view on sign-out. Missing edit or
restore handlers leave the view read-only. A current revision cannot be
restored. For a direct write supply `confirmRestore`. Otherwise open an
explicit review form. The server must check access and the reviewed head,
then append a revision in one transaction. Throw `HistoryConflictError`
only with a message safe for the viewer. Other exceptions remain private.

## Verify changes

In a standalone CDK checkout with Node 22, use `npm ci` and `npm test`.
The tests exercise server-rendered semantics, paging, deferred imports,
retry and unmount behavior.

The core and each optional package initialize the pinned checkout before
building. Run `bash lib/ci/check-pin.sh` in the consumer after checkout.
Component repositories invoke `bash lib/ci/verify-component.sh <id>` through
their own `ci/verify.sh`. The verifier checks the repository identity and
Git revision, tests offline in a pinned Docker image and checks the npm
archive before publication. Each package keeps its own public contract.
The UI and build tools stay outside those server archives.

To adopt a reviewed update, fetch the CDK and check out the chosen commit
in `lib/`, commit the changed gitlink in each consumer, and rerun the
consumer's tests. CI always uses that commit.
