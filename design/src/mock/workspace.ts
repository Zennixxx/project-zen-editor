import type { GitStatus } from './files';

export interface ScmFile {
  name: string;
  dir: string;
  status: GitStatus;
}

export const STAGED: ScmFile[] = [
  { name: 'models.py', dir: 'src/orders', status: 'A' },
  { name: 'Заказы.md', dir: 'docs/отчёты', status: 'A' },
];

export const UNSTAGED: ScmFile[] = [
  { name: 'service.py', dir: 'src/orders', status: 'M' },
  { name: 'routes.ts', dir: 'web', status: 'M' },
  { name: 'test_service.py', dir: 'tests', status: 'U' },
  { name: 'Отчёт за ноябрь.md', dir: 'docs/отчёты', status: 'U' },
  { name: 'legacy_utils.py', dir: 'src/orders', status: 'D' },
];

export interface SearchMatch {
  line: number;
  before: string;
  match: string;
  after: string;
}

export const SEARCH_RESULTS: { file: string; dir: string; matches: SearchMatch[] }[] = [
  {
    file: 'service.py',
    dir: 'src/orders',
    matches: [
      { line: 11, before: '', match: 'MAX_RETRIES', after: ' = 3' },
      { line: 33, before: 'for attempt in range(1, ', match: 'MAX_RETRIES', after: ' + 1):' },
    ],
  },
  {
    file: 'test_service.py',
    dir: 'tests',
    matches: [
      { line: 8, before: 'from orders.service import ', match: 'MAX_RETRIES', after: ', OrderService' },
      { line: 31, before: 'assert repo.calls == ', match: 'MAX_RETRIES', after: '' },
    ],
  },
  { file: 'README.md', dir: '', matches: [{ line: 13, before: 'Set `', match: 'MAX_RETRIES', after: '` to change the limit' }] },
];

export interface Problem {
  severity: 'error' | 'warning' | 'info';
  message: string;
  source: string;
  line: number;
  column: number;
}

export const PROBLEMS: { file: string; dir: string; items: Problem[] }[] = [
  {
    file: 'service.py',
    dir: 'src/orders',
    items: [
      { severity: 'error', message: '"Repository" is not defined', source: 'basedpyright(reportUndefinedVariable)', line: 28, column: 34 },
      { severity: 'warning', message: 'Logging statement uses f-string', source: 'ruff(G004)', line: 41, column: 32 },
    ],
  },
  {
    file: 'OrderService.cs',
    dir: 'Services',
    items: [{ severity: 'warning', message: 'Dereference of a possibly null reference.', source: 'csharp-ls(CS8602)', line: 15, column: 17 }],
  },
];

export const OUTPUT_LINES = [
  '[10:42:03] basedpyright 1.31.4 starting',
  '[10:42:03] Python interpreter: D:\\work\\orders-service\\.venv\\Scripts\\python.exe',
  '[10:42:04] Found 14 source files',
  '[10:42:05] Background analysis finished in 1.21s',
  '[10:42:11] ruff server 0.13.2 ready',
];

export interface DiffSide {
  n: number;
  text: string;
  /** Changed character range inside the line. */
  range?: [number, number];
}

export interface DiffRow {
  left?: DiffSide;
  right?: DiffSide;
  changed?: boolean;
}

const same = (l: number, r: number, text: string): DiffRow => ({ left: { n: l, text }, right: { n: r, text } });

export const SERVICE_DIFF: DiffRow[] = [
  same(32, 32, '        # Retry transient storage errors with exponential backoff'),
  same(33, 33, '        for attempt in range(1, MAX_RETRIES + 1):'),
  same(34, 34, '            try:'),
  same(35, 35, '                if not dry_run:'),
  same(36, 36, '                    await self._repo.save(order)'),
  { left: { n: 37, text: '                logger.info("Saved order")' }, changed: true },
  { right: { n: 37, text: '                logger.info("Saved order %d for %s", order.id, order.customer)' }, changed: true },
  same(38, 38, '                return True'),
  { left: { n: 39, text: '            except ConnectionError as exc:', range: [19, 34] }, right: { n: 39, text: '            except (ConnectionError, OSError) as exc:', range: [19, 45] }, changed: true },
  same(40, 40, '                delay = 0.5 * 2 ** attempt'),
  { right: { n: 41, text: '                metrics.retries.inc()' }, changed: true },
  same(41, 42, '                await asyncio.sleep(delay)'),
  same(42, 43, '        return False'),
];

export const CALL_STACK = [
  { name: 'process', location: 'service.py:36', current: true },
  { name: 'handle_order', location: 'worker.py:58' },
  { name: 'run', location: 'asyncio/runners.py:118', dim: true },
  { name: '<module>', location: 'service.py:47' },
];

export interface VariableNode {
  name: string;
  value: string;
  open?: boolean;
  children?: VariableNode[];
}

export const VARIABLES: VariableNode[] = [
  { name: 'attempt', value: '1' },
  { name: 'dry_run', value: 'False' },
  {
    name: 'order',
    value: 'Order(id=1, customer="Anna")',
    open: true,
    children: [
      { name: 'id', value: '1' },
      { name: 'customer', value: '"Anna"' },
      { name: 'items', value: 'list (2)' },
    ],
  },
  { name: 'self', value: '<OrderService>' },
];

export const WATCHES = [
  { name: 'order.total', value: "Decimal('43.29')" },
  { name: 'len(order.items)', value: '2' },
  { name: 'retry_budget', value: "NameError: name 'retry_budget' is not defined", error: true },
];

export const BREAKPOINTS = [
  { file: 'service.py', line: 36, enabled: true },
  { file: 'service.py', line: 40, enabled: true, condition: 'attempt > 1' },
  { file: 'worker.py', line: 58, enabled: false },
];

export const CONSOLE_LINES: { kind: 'in' | 'out' | 'err' | 'log'; text: string }[] = [
  { kind: 'log', text: 'Connected to debugpy 1.8.16 (pid 18240)' },
  { kind: 'in', text: 'order.total' },
  { kind: 'out', text: "Decimal('43.29')" },
  { kind: 'in', text: 'order.items[0]' },
  { kind: 'out', text: "('SKU-1', 2, Decimal('10.00'))" },
  { kind: 'in', text: 'order.missing' },
  { kind: 'err', text: "AttributeError: 'Order' object has no attribute 'missing'" },
];

export const OUTLINE: { name: string; kind: 'class' | 'method' | 'property' | 'field' | 'function' | 'constant'; depth: number; active?: boolean }[] = [
  { name: 'MAX_RETRIES', kind: 'constant', depth: 0 },
  { name: 'TAX_RATE', kind: 'constant', depth: 0 },
  { name: 'Order', kind: 'class', depth: 0 },
  { name: 'id', kind: 'field', depth: 1 },
  { name: 'customer', kind: 'field', depth: 1 },
  { name: 'items', kind: 'field', depth: 1 },
  { name: 'total', kind: 'property', depth: 1 },
  { name: 'OrderService', kind: 'class', depth: 0 },
  { name: '__init__', kind: 'method', depth: 1 },
  { name: 'process', kind: 'method', depth: 1, active: true },
];

export const COMMANDS: { label: string; prefix?: string; shortcut?: string; recent?: boolean }[] = [
  { label: 'Open Settings (JSON)', prefix: 'Preferences', recent: true },
  { label: 'Toggle Zen Mode', prefix: 'View', shortcut: 'Ctrl+K Z', recent: true },
  { label: 'Reset Layout', prefix: 'View', recent: true },
  { label: 'Format Document', shortcut: 'Shift+Alt+F' },
  { label: 'Go to Symbol in Workspace…', shortcut: 'Ctrl+T' },
  { label: 'Select Interpreter', prefix: 'Python' },
  { label: 'New Terminal', prefix: 'Terminal', shortcut: 'Ctrl+Shift+`' },
  { label: 'Stage All Changes', prefix: 'Git' },
  { label: 'New Agent Chat', prefix: 'Agent', shortcut: 'Ctrl+L' },
];

export const QUICK_OPEN = [
  { name: 'service.py', dir: 'src/orders', query: 'srv' },
  { name: 'test_service.py', dir: 'tests', query: 'srv' },
  { name: 'OrderService.cs', dir: 'Services', query: 'srv' },
  { name: 'server.toml', dir: 'config', query: 'srv' },
  { name: 'observers.py', dir: 'src/orders/events', query: 'srv' },
];

export const BRANCHES = {
  local: [
    { name: 'main', detail: '3 hours ago', current: true },
    { name: 'feature/retry-metrics', detail: 'yesterday' },
    { name: 'fix/заказы-кодировка', detail: '4 days ago' },
  ],
  remote: [
    { name: 'origin/main', detail: '3 hours ago' },
    { name: 'origin/feature/retry-metrics', detail: 'yesterday' },
    { name: 'origin/release/0.4', detail: '2 weeks ago' },
  ],
};

export const RECENT_WORKSPACES = [
  { name: 'orders-service', path: 'D:\\work\\orders-service', when: 'today' },
  { name: 'billing-api', path: 'D:\\work\\billing-api', when: 'yesterday' },
  { name: 'zen-editor', path: 'D:\\Programming\\project-zen-editor', when: '3 days ago' },
  { name: 'Диплом', path: 'C:\\Users\\Pavel\\Documents\\Диплом', when: 'last week' },
];

export const CHAT_HISTORY = [
  { title: 'Retry loop and OSError handling', when: 'Today, 10:42', turns: 6, active: true },
  { title: 'Add Prometheus metrics to the worker', when: 'Today, 09:15', turns: 11 },
  { title: 'Почему падает test_service', when: 'Yesterday', turns: 4 },
  { title: 'Migrate models to StrEnum', when: 'Nov 5', turns: 9 },
  { title: 'Explain the checkpoint flow', when: 'Nov 2', turns: 3 },
];

export interface KeybindingRow {
  command: string;
  keys: string;
  when?: string;
  source: 'Default' | 'User';
}

export const KEYBINDINGS: KeybindingRow[] = [
  { command: 'Command Palette', keys: 'Ctrl+Shift+P', source: 'Default' },
  { command: 'Go to File', keys: 'Ctrl+P', source: 'Default' },
  { command: 'Toggle Sidebar', keys: 'Ctrl+B', source: 'Default' },
  { command: 'Toggle Panel', keys: 'Ctrl+J', source: 'Default' },
  { command: 'Toggle Terminal', keys: 'Ctrl+`', when: 'terminalFocus', source: 'User' },
  { command: 'Format Document', keys: 'Shift+Alt+F', when: 'editorFocus', source: 'Default' },
  { command: 'New Agent Chat', keys: 'Ctrl+L', source: 'User' },
  { command: 'Start Debugging', keys: 'F5', source: 'Default' },
  { command: 'Accept All Agent Edits', keys: 'Ctrl+Shift+Enter', when: 'agentReview', source: 'Default' },
  { command: 'Toggle Zen Mode', keys: 'Ctrl+K Z', source: 'Default' },
];
