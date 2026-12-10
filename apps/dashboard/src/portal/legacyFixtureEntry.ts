import { mountNativeArcanePortal } from './portalApp.ts';
import { LocalHttpTransport, McpAppTransport } from '../transport/index.ts';

function boot() {
  const rootEl = document.getElementById('ma-mount') ?? document.body;
  const params = new URLSearchParams(window.location.search);
  const httpBase = params.get('coreUrl');
  const httpToken = window.location.hash.length > 1 ? window.location.hash.slice(1) : '';
  const projectId = params.get('project') || '';

  const transport = httpBase && httpToken && projectId
    ? new LocalHttpTransport({ baseUrl: httpBase, token: httpToken, projectId })
    : new McpAppTransport();

  mountNativeArcanePortal(rootEl, { transport, projectId: projectId || undefined });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}
