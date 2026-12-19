import { describe, expect, it } from 'vitest';
import { extractFallbackSymbols, extractJsonSymbols, extractMarkdownSymbols } from './fallbackSymbols';

describe('extractMarkdownSymbols', () => {
  it('extracts nested headings hierarchy with line ranges', () => {
    const md = [
      '# Title',
      'Intro paragraph',
      '## Getting Started',
      'Some text',
      '### Installation',
      'npm install',
      '### Usage',
      'import x',
      '## Architecture',
      'Details',
    ].join('\n');

    const symbols = extractMarkdownSymbols(md);
    expect(symbols).toHaveLength(1);
    const title = symbols[0]!;
    expect(title.name).toBe('Title');
    expect(title.detail).toBe('h1');
    expect(title.range.startLine).toBe(1);
    expect(title.range.endLine).toBe(10);
    expect(title.children).toHaveLength(2);

    const gettingStarted = title.children[0]!;
    expect(gettingStarted.name).toBe('Getting Started');
    expect(gettingStarted.detail).toBe('h2');
    expect(gettingStarted.range.startLine).toBe(3);
    expect(gettingStarted.range.endLine).toBe(8);
    expect(gettingStarted.children).toHaveLength(2);
    expect(gettingStarted.children[0]!.name).toBe('Installation');
    expect(gettingStarted.children[1]!.name).toBe('Usage');

    const arch = title.children[1]!;
    expect(arch.name).toBe('Architecture');
    expect(arch.range.startLine).toBe(9);
    expect(arch.range.endLine).toBe(10);
  });

  it('ignores headings inside code blocks', () => {
    const md = ['# Main', '```markdown', '# Fake Heading', '```', '## Sub'].join('\n');
    const symbols = extractMarkdownSymbols(md);
    expect(symbols).toHaveLength(1);
    expect(symbols[0]!.children).toHaveLength(1);
    expect(symbols[0]!.children[0]!.name).toBe('Sub');
  });
});

describe('extractJsonSymbols', () => {
  it('extracts top-level and nested keys', () => {
    const json = JSON.stringify(
      {
        name: 'zen-editor',
        version: '1.0.0',
        scripts: {
          build: 'vite build',
          test: 'vitest',
        },
        contributors: [{ name: 'Alice' }, { name: 'Bob' }],
      },
      null,
      2,
    );

    const symbols = extractJsonSymbols(json);
    expect(symbols.map((s) => s.name)).toEqual(['name', 'version', 'scripts', 'contributors']);

    const scripts = symbols.find((s) => s.name === 'scripts');
    expect(scripts?.kind).toBe('object');
    expect(scripts?.children.map((c) => c.name)).toEqual(['build', 'test']);

    const contributors = symbols.find((s) => s.name === 'contributors');
    expect(contributors?.kind).toBe('array');
    expect(contributors?.children).toHaveLength(2);
    expect(contributors?.children[0]?.children[0]?.name).toBe('name');
  });
});

describe('extractFallbackSymbols for code', () => {
  it('extracts TypeScript classes, interfaces, types, and functions', () => {
    const code = [
      'export interface UserConfig {',
      '  theme: string;',
      '}',
      '',
      'export type ThemeName = "dark" | "light";',
      '',
      'export class EditorService {',
      '  constructor() {}',
      '  openFile(path: string) {',
      '    return path;',
      '  }',
      '}',
      '',
      'export function initApp() {',
      '  return true;',
      '}',
    ].join('\n');

    const symbols = extractFallbackSymbols('service.ts', code);
    expect(symbols.map((s) => s.name)).toEqual(['UserConfig', 'ThemeName', 'EditorService', 'initApp']);

    const cls = symbols.find((s) => s.name === 'EditorService');
    expect(cls?.kind).toBe('class');
    expect(cls?.children.map((c) => c.name)).toEqual(['constructor', 'openFile']);
  });

  it('extracts Go structs, interfaces, and functions/methods', () => {
    const goCode = [
      'package main',
      '',
      'type Server struct {',
      '  port int',
      '}',
      '',
      'type Handler interface {',
      '  Handle()',
      '}',
      '',
      'func (s *Server) Start() error {',
      '  return nil',
      '}',
      '',
      'func NewServer() *Server {',
      '  return &Server{}',
      '}',
    ].join('\n');

    const symbols = extractFallbackSymbols('main.go', goCode);
    expect(symbols.map((s) => s.name)).toEqual(['Server', 'Handler', 'Start', 'NewServer']);
    expect(symbols.find((s) => s.name === 'Server')?.kind).toBe('struct');
    expect(symbols.find((s) => s.name === 'Handler')?.kind).toBe('interface');
    expect(symbols.find((s) => s.name === 'Start')?.kind).toBe('method');
    expect(symbols.find((s) => s.name === 'NewServer')?.kind).toBe('function');
  });

  it('extracts Python classes and methods with hierarchy', () => {
    const pyCode = [
      'class OrderService:',
      '    def __init__(self):',
      '        pass',
      '',
      '    def process(self, order):',
      '        return True',
      '',
      'def helper():',
      '    pass',
    ].join('\n');

    const symbols = extractFallbackSymbols('service.py', pyCode);
    expect(symbols.map((s) => s.name)).toEqual(['OrderService', 'helper']);
    const cls = symbols[0]!;
    expect(cls.kind).toBe('class');
    expect(cls.children.map((c) => c.name)).toEqual(['__init__', 'process']);
    expect(cls.children[0]?.kind).toBe('method');
  });
});
