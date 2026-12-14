import { beforeEach, describe, expect, it } from 'vitest';
import { clearProgress, serversFor, setProgress, setServers, setServerStatus, useLsp } from './store';

const server = (id: string, languages: string[] | null, state = 'stopped') => ({ id, name: id, languages, state, generation: 0, message: '', installCommand: '' });

beforeEach(() => useLsp.setState({ servers: {}, order: [], progress: {}, interpreters: [] }));

describe('lsp store', () => {
  it('finds servers by language and keeps backend order', () => {
    setServers([server('basedpyright', ['python']), server('ruff', ['python']), server('csharp-ls', ['csharp']), server('odd', null)]);
    expect(serversFor('python').map((item) => item.id)).toEqual(['basedpyright', 'ruff']);
    expect(serversFor('csharp')).toHaveLength(1);
    expect(serversFor('go')).toEqual([]);
  });

  it('updates a status in place', () => {
    setServers([server('ruff', ['python'])]);
    setServerStatus({ ...server('ruff', ['python'], 'running'), generation: 2 });
    expect(useLsp.getState().servers.ruff?.generation).toBe(2);
    expect(useLsp.getState().order).toEqual(['ruff']);
  });

  it('tracks progress until it ends', () => {
    const base = { server: 'basedpyright', token: '1', title: 'Indexing', message: '', percentage: 0, done: false };
    setProgress(base);
    setProgress({ ...base, token: '2' });
    expect(Object.keys(useLsp.getState().progress)).toHaveLength(2);
    setProgress({ ...base, done: true });
    expect(Object.keys(useLsp.getState().progress)).toEqual(['basedpyright:2']);
    clearProgress('basedpyright');
    expect(useLsp.getState().progress).toEqual({});
  });
});
