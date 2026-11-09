function globToRegex(glob: string): RegExp {
  const pattern = glob
    .replaceAll('\\', '/')
    .replace(/^\.?\//, '')
    .replace(/\/$/, '');
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern.charAt(i);
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        i += 1;
        if (pattern[i + 1] === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
    } else if (char === '?') {
      out += '[^/]';
    } else if (char === '{') {
      out += '(?:';
    } else if (char === '}') {
      out += ')';
    } else if (char === ',' && out.lastIndexOf('(?:') > out.lastIndexOf(')')) {
      out += '|';
    } else {
      out += char.replace(/[.+^$()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`, 'i');
}

export type PathFilter = (relativePath: string) => boolean;

/** Builds a test for paths relative to the workspace, with forward slashes. */
export function compileGlobs(globs: string[]): PathFilter {
  const compiled = globs.map(globToRegex);
  return (path) => compiled.some((regex) => regex.test(path));
}
