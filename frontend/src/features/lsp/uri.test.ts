import { describe, expect, it } from 'vitest';
import { fsPathFromLspUri, lspUriFromUriPath, pathKey } from './uri';

describe('lspUriFromUriPath', () => {
  it('keeps the drive colon and encodes other characters', () => {
    expect(lspUriFromUriPath('/C:/Users/Pavlo Z/my project/a#b.py')).toBe('file:///C:/Users/Pavlo%20Z/my%20project/a%23b.py');
  });

  it('handles POSIX paths', () => {
    expect(lspUriFromUriPath('/home/dev/app.py')).toBe('file:///home/dev/app.py');
  });
});

describe('fsPathFromLspUri', () => {
  it('reads both drive spellings', () => {
    expect(fsPathFromLspUri('file:///c%3A/Users/dev/a%20b.py')).toBe('C:\\Users\\dev\\a b.py');
    expect(fsPathFromLspUri('file:///C:/Users/dev/a%20b.py')).toBe('C:\\Users\\dev\\a b.py');
  });

  it('reads POSIX and UNC paths', () => {
    expect(fsPathFromLspUri('file:///home/dev/app.py')).toBe('/home/dev/app.py');
    expect(fsPathFromLspUri('file://server/share/a.py')).toBe('\\\\server\\share\\a.py');
  });

  it('rejects other schemes and broken escapes', () => {
    expect(fsPathFromLspUri('untitled:Untitled-1')).toBeNull();
    expect(fsPathFromLspUri('file:///a/%E0%A4%A')).toBeNull();
  });
});

describe('pathKey', () => {
  it('ignores drive case and separators', () => {
    expect(pathKey('C:\\a\\b.py')).toBe(pathKey('c:/a/b.py'));
    expect(pathKey('/a/B.py')).not.toBe(pathKey('/a/b.py'));
  });
});
