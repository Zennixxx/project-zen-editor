export type Tone = 'fg' | 'muted' | 'success' | 'error' | 'warning' | 'info';

export interface TermSpan {
  text: string;
  tone?: Tone;
  /** Find-widget highlight. */
  mark?: 'match' | 'current';
}

const PROMPT = 'PS D:\\work\\Orders.Api> ';

export const DOTNET_BUILD_LINES: TermSpan[][] = [
  [{ text: PROMPT, tone: 'success' }, { text: 'dotnet build' }],
  [{ text: '  Determining projects to restore...', tone: 'muted' }],
  [{ text: '  All projects are up-to-date for restore.', tone: 'muted' }],
  [{ text: 'D:\\work\\Orders.Api\\Services\\OrderService.cs(41,17): ', tone: 'info' }, { text: 'warning CS8602', tone: 'warning' }, { text: ': Dereference of a possibly null reference.', tone: 'fg' }],
  [{ text: 'D:\\work\\Orders.Api\\Services\\OrderService.cs(58,24): ', tone: 'info' }, { text: 'error CS0103', tone: 'error' }, { text: ": The name 'retryPolicy' does not exist in the current context", tone: 'fg' }],
  [],
  [{ text: 'Build FAILED.', tone: 'error' }],
  [{ text: '    1 Warning(s)', tone: 'warning' }],
  [{ text: '    1 Error(s)', tone: 'error' }],
  [{ text: 'Time Elapsed 00:00:03.14', tone: 'muted' }],
  [{ text: PROMPT, tone: 'success' }],
];

export const FIND_LINES: TermSpan[][] = [
  [{ text: PROMPT, tone: 'success' }, { text: 'dotnet build' }],
  [{ text: 'Services\\OrderService.cs(58,24): ', tone: 'info' }, { text: 'error', tone: 'error', mark: 'current' }, { text: " CS0103: The name 'retryPolicy' does not exist", tone: 'fg' }],
  [{ text: 'Services\\Mapper.cs(12,8): ', tone: 'info' }, { text: 'error', tone: 'error', mark: 'match' }, { text: ' CS1002: ; expected', tone: 'fg' }],
  [],
  [{ text: 'Build FAILED.', tone: 'error' }],
  [{ text: '    2 ', tone: 'error' }, { text: 'Error', tone: 'error', mark: 'match' }, { text: '(s)', tone: 'error' }],
  [{ text: PROMPT, tone: 'success' }],
];

export const SHELL_LINES = (prompt: string, command = ''): TermSpan[][] => [[{ text: prompt, tone: 'success' }, { text: command }]];

export const RUN_LINES: TermSpan[][] = [
  [{ text: PROMPT.replace('Orders.Api', 'orders-service'), tone: 'success' }, { text: '.venv\\Scripts\\python.exe src\\orders\\service.py' }],
  [{ text: 'INFO  Saved order 1 for Anna', tone: 'info' }],
  [{ text: 'INFO  Saved order 2 for Борис', tone: 'info' }],
  [{ text: 'WARN  Attempt 1 failed: ConnectionError(), retry in 1.0s', tone: 'warning' }],
  [{ text: 'INFO  Saved order 3 for Chen', tone: 'info' }],
  [],
  [{ text: 'Process finished with exit code 0', tone: 'muted' }],
  [{ text: PROMPT.replace('Orders.Api', 'orders-service'), tone: 'success' }],
];

export const TERMINAL_LINES: TermSpan[][] = [
  [{ text: 'PS D:\\work\\orders-service> ', tone: 'success' }, { text: 'pytest -q' }],
  [{ text: '.......F..                                                         [100%]', tone: 'muted' }],
  [],
  [{ text: '================================= FAILURES =================================', tone: 'error' }],
  [{ text: '_________________________ test_process_retries _____________________________', tone: 'error' }],
  [],
  [{ text: '    async def ', tone: 'muted' }, { text: 'test_process_retries', tone: 'warning' }, { text: '(repo):', tone: 'muted' }],
  [{ text: '>       assert await service.process(order) is True', tone: 'fg' }],
  [{ text: 'E       AssertionError: assert False is True', tone: 'error' }],
  [],
  [{ text: 'tests/test_service.py', tone: 'info' }, { text: ':14: AssertionError', tone: 'muted' }],
  [{ text: '1 failed', tone: 'error' }, { text: ', 9 passed', tone: 'success' }, { text: ' in 0.42s', tone: 'muted' }],
  [{ text: 'PS D:\\work\\orders-service> ', tone: 'success' }],
];
