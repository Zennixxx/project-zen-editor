import type { MonacoApi } from './monacoRuntime';

export type { MonacoApi };

/** Loads and boots Monaco on first use, so the shell paints without its code. */
export async function startMonaco(): Promise<MonacoApi> {
  const runtime = await import('./monacoRuntime');
  return runtime.startMonaco();
}
