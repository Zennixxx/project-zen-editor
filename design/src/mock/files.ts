import type { BundledLanguage, SpecialLanguage } from 'shiki';
import { CSHARP_SAMPLE, DUMP_LOG_SAMPLE, MODELS_SAMPLE, PYPROJECT_SAMPLE, PYTHON_SAMPLE, README_SAMPLE, ROUTES_SAMPLE } from './code';

export type GitStatus = 'M' | 'A' | 'U' | 'D' | 'C';

export interface TreeNode {
  name: string;
  kind: 'file' | 'folder';
  open?: boolean;
  git?: GitStatus;
  ignored?: boolean;
  selected?: boolean;
  /** Selection belongs to the focused list. */
  focused?: boolean;
  renaming?: boolean;
  dragOver?: boolean;
  loading?: boolean;
  children?: TreeNode[];
}

export const PROJECT_NAME = 'orders-service';

export const FILE_TREE: TreeNode[] = [
  { name: '.venv', kind: 'folder', ignored: true },
  {
    name: 'src',
    kind: 'folder',
    open: true,
    children: [
      {
        name: 'orders',
        kind: 'folder',
        open: true,
        children: [
          { name: '__init__.py', kind: 'file' },
          { name: 'models.py', kind: 'file', git: 'A' },
          { name: 'repository.py', kind: 'file' },
          { name: 'service.py', kind: 'file', git: 'M', selected: true },
        ],
      },
    ],
  },
  {
    name: 'tests',
    kind: 'folder',
    open: true,
    children: [{ name: 'test_service.py', kind: 'file', git: 'U' }],
  },
  {
    name: 'web',
    kind: 'folder',
    open: true,
    children: [{ name: 'routes.ts', kind: 'file', git: 'M' }],
  },
  { name: 'pyproject.toml', kind: 'file' },
  { name: 'README.md', kind: 'file' },
  { name: 'Заказы.md', kind: 'file', git: 'U' },
];

export interface EditorFile {
  path: string;
  lang: BundledLanguage | SpecialLanguage;
  activeLine: number;
  code: string;
}

export const EDITOR_FILES: Record<string, EditorFile> = {
  'service.py': { path: 'src/orders/service.py', lang: 'python', activeLine: 32, code: PYTHON_SAMPLE },
  'models.py': { path: 'src/orders/models.py', lang: 'python', activeLine: 18, code: MODELS_SAMPLE },
  'routes.ts': { path: 'web/routes.ts', lang: 'typescript', activeLine: 16, code: ROUTES_SAMPLE },
  'README.md': { path: 'README.md', lang: 'markdown', activeLine: 3, code: README_SAMPLE },
  'OrderService.cs': { path: 'Services/OrderService.cs', lang: 'csharp', activeLine: 15, code: CSHARP_SAMPLE },
  'dump.log': { path: 'logs/dump.log', lang: 'text', activeLine: 0, code: DUMP_LOG_SAMPLE },
  'pyproject.toml': { path: 'pyproject.toml', lang: 'toml', activeLine: 4, code: PYPROJECT_SAMPLE },
};

/** The same tree with one node patched, for Explorer states. */
export function patchTree(tree: TreeNode[], patches: Record<string, Partial<TreeNode>>): TreeNode[] {
  return tree.map((node) => ({
    ...node,
    ...patches[node.name],
    children: node.children && patchTree(node.children, patches),
  }));
}
