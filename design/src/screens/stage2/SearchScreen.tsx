import type { ScreenProps } from '../../app/screen';
import type { DiffRow } from '../../mock/workspace';
import { DiffView } from '../../panels/DiffView';
import { SearchView } from '../../panels/SearchView';
import { editorView, sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

const PREVIEW: DiffRow[] = [
  { left: { n: 11, text: 'MAX_RETRIES = 3', range: [0, 11] }, right: { n: 11, text: 'RETRY_LIMIT = 3', range: [0, 11] }, changed: true },
  { left: { n: 12, text: 'TAX_RATE = Decimal("0.0825")' }, right: { n: 12, text: 'TAX_RATE = Decimal("0.0825")' } },
  { left: { n: 33, text: '        for attempt in range(1, MAX_RETRIES + 1):', range: [32, 43] }, right: { n: 33, text: '        for attempt in range(1, RETRY_LIMIT + 1):', range: [32, 43] }, changed: true },
];

export function SearchScreen({ state }: ScreenProps) {
  const replace = state === 'replace';
  return (
    <Workbench
      activity="Search"
      sidebar={sidebarView('Search', <SearchView replace={replace} />)}
      focus="sidebar"
      editors={[
        [
          replace
            ? { id: 'preview', title: 'service.py ↔ (Replace Preview)', node: <DiffView rows={PREVIEW} lang="python" mode="side" />, actions: 'editor' }
            : editorView('service.py', { indentGuides: 4, selections: [{ line: 11, from: 0, to: 11 }, { line: 33, from: 32, to: 43 }], activeLine: 33, revealLine: 8 }),
        ],
      ]}
    />
  );
}
