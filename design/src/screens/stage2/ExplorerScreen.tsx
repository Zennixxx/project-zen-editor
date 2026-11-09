import type { ScreenProps } from '../../app/screen';
import { FILE_TREE, patchTree, type TreeNode } from '../../mock/files';
import { explorerView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

const IGNORED: TreeNode[] = [
  { name: '__pycache__', kind: 'folder', ignored: true },
  { name: 'dist', kind: 'folder', ignored: true },
  { name: 'coverage.xml', kind: 'file', ignored: true },
  { name: '.env.local', kind: 'file', ignored: true },
];

function tree(state: string): TreeNode[] {
  switch (state) {
    case 'multi':
      return patchTree(FILE_TREE, {
        'service.py': { selected: true, focused: true },
        'models.py': { selected: true, focused: true },
        'repository.py': { selected: true, focused: true },
      });
    case 'rename':
      return patchTree(FILE_TREE, { 'service.py': { selected: false }, 'models.py': { renaming: true } });
    case 'ignored':
      return [...IGNORED, ...FILE_TREE];
    case 'drag':
      return patchTree(FILE_TREE, { tests: { dragOver: true } });
    case 'loading':
      return patchTree(FILE_TREE, { web: { loading: true, children: [] } });
    default:
      return FILE_TREE;
  }
}

export function ExplorerScreen({ state }: ScreenProps) {
  return <Workbench sidebar={explorerView({ tree: tree(state) })} focus="explorer" />;
}
