const DRIVE_PATH = /^\/[A-Za-z]:/;
const DRIVE_SEGMENT = /^[A-Za-z]:$/;
const FILE_URI = /^file:\/\/([^/]*)(\/.*)?$/i;

/** Encodes the `path` of a Monaco `file:` URI (forward slashes, `/C:/dir/a.py`) as the document URI sent to servers. */
export function lspUriFromUriPath(uriPath: string): string {
  const encoded = uriPath
    .split('/')
    .map((segment, index) => (index === 1 && DRIVE_SEGMENT.test(segment) ? segment : encodeURIComponent(segment)))
    .join('/');
  return `file://${encoded}`;
}

function decode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** The file system path behind a `file:` URI, or null for other schemes. `c%3A` and `C:` spellings give the same path. */
export function fsPathFromLspUri(uri: string): string | null {
  const match = FILE_URI.exec(uri);
  if (!match) return null;
  const authority = decode(match[1] ?? '');
  const path = decode(match[2] ?? '/');
  if (authority === null || path === null) return null;
  if (DRIVE_PATH.test(path)) return `${path[1]?.toUpperCase() ?? ''}:${path.slice(3).replaceAll('/', '\\')}`;
  if (authority && authority.toLowerCase() !== 'localhost') return `\\\\${authority}${path.replaceAll('/', '\\')}`;
  return path;
}

/** Key for comparing paths that differ in drive letter case or separators. */
export function pathKey(path: string): string {
  const unified = path.replaceAll('\\', '/');
  return DRIVE_SEGMENT.test(unified.slice(0, 2)) ? unified.charAt(0).toLowerCase() + unified.slice(1) : unified;
}
