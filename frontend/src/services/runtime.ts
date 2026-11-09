interface HostWindow {
  chrome?: { webview?: unknown };
  webkit?: { messageHandlers?: { external?: unknown } };
}

/** False in a regular browser, where services fall back to local stand-ins. */
export function isDesktop(): boolean {
  const host = window as unknown as HostWindow;
  return Boolean(host.chrome?.webview ?? host.webkit?.messageHandlers?.external);
}
