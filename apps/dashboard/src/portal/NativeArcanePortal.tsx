import React, { useEffect, useRef } from 'react';
import { mountNativeArcanePortal } from './portalApp.ts';
import { LocalHttpTransport, type PortalTransport } from '../transport/index.ts';

export interface NativeArcanePortalProps {
  baseUrl?: string;
  token?: string;
  projectId?: string;
  transport?: PortalTransport;
}

/**
 * Shared React adapter hosting the exact same unified Arcane Library portal engine
 * used in standalone MCP App mode (P48 single-frontend reuse).
 */
export const NativeArcanePortal: React.FC<NativeArcanePortalProps> = ({
  baseUrl,
  token,
  projectId,
  transport
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const activeTransport =
      transport ??
      (baseUrl && token && projectId ? new LocalHttpTransport({ baseUrl, token, projectId }) : undefined);
    const handle = mountNativeArcanePortal(el, { transport: activeTransport, projectId });
    return () => {
      handle.destroy();
    };
  }, [baseUrl, token, projectId, transport]);

  return <div ref={hostRef} className="ma-unified-portal-host" />;
};
