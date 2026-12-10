const icons = import.meta.glob<string>(
  '/node_modules/material-icon-theme/icons/{python,typescript,markdown,toml,json,document,csharp,image,exe,console,xml,lock,log,readme,git,settings,folder-base,folder-base-open,folder-src,folder-src-open,folder-test,folder-test-open,folder-client,folder-client-open,folder-environment,folder-environment-open,folder-python,folder-python-open}.svg',
  { eager: true, query: '?url', import: 'default' },
);

function url(name: string): string {
  return icons[`/node_modules/material-icon-theme/icons/${name}.svg`] ?? icons['/node_modules/material-icon-theme/icons/document.svg'] ?? '';
}

const FILE_ICONS: Record<string, string> = {
  py: 'python',
  ts: 'typescript',
  md: 'markdown',
  toml: 'toml',
  json: 'json',
  cs: 'csharp',
  csproj: 'xml',
  sln: 'xml',
  png: 'image',
  svg: 'image',
  bin: 'exe',
  dll: 'exe',
  log: 'log',
  lock: 'lock',
  ps1: 'console',
};

const FOLDER_ICONS: Record<string, string> = {
  src: 'folder-src',
  tests: 'folder-test',
  web: 'folder-client',
  '.venv': 'folder-environment',
  orders: 'folder-python',
};

export function fileIconUrl(name: string): string {
  if (name.toLowerCase() === 'readme.md') return url('readme');
  const ext = name.split('.').pop() ?? '';
  return url(FILE_ICONS[ext] ?? 'document');
}

export function folderIconUrl(name: string, open: boolean): string {
  const base = FOLDER_ICONS[name] ?? 'folder-base';
  return url(open ? `${base}-open` : base);
}
