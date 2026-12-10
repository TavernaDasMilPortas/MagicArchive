import { mountNativeArcanePortal } from './portalApp.ts';
import { McpAppTransport } from '../transport/index.ts';

function boot() {
  const rootEl = document.getElementById('ma-mount') ?? document.body;
  mountNativeArcanePortal(rootEl, { transport: new McpAppTransport() });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}
