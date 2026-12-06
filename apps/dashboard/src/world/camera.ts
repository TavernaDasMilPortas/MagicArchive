import { TILE_SIZE, type CameraState, type WorldLayout } from './model.ts';

export type SemanticLod = 'far' | 'mid' | 'near';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 5.0;

export function createInitialCamera(layout: WorldLayout, viewportW: number, viewportH: number): CameraState {
  const cx = ((layout.bounds.minX + layout.bounds.maxX + 1) * TILE_SIZE) / 2;
  const cy = ((layout.bounds.minY + layout.bounds.maxY + 1) * TILE_SIZE) / 2;
  const worldW = Math.max(160, layout.bounds.width * TILE_SIZE);
  const worldH = Math.max(160, layout.bounds.height * TILE_SIZE);
  const fit = Math.min(2.0, Math.max(MIN_ZOOM, Math.min((viewportW * 0.96) / worldW, (viewportH * 0.94) / worldH)));
  return {
    centerX: cx,
    centerY: cy,
    zoom: fit,
    targetCenterX: cx,
    targetCenterY: cy,
    targetZoom: fit
  };
}

export function clampCameraToLayout(cam: CameraState, layout?: WorldLayout | null): CameraState {
  if (!layout) return cam;
  const worldMinX = layout.bounds.minX * TILE_SIZE;
  const worldMaxX = (layout.bounds.maxX + 1) * TILE_SIZE;
  const worldMinY = layout.bounds.minY * TILE_SIZE;
  const worldMaxY = (layout.bounds.maxY + 1) * TILE_SIZE;
  const worldW = Math.max(TILE_SIZE, worldMaxX - worldMinX);
  const worldH = Math.max(TILE_SIZE, worldMaxY - worldMinY);
  const padX = Math.max(240, worldW * 0.5);
  const padY = Math.max(240, worldH * 0.5);
  const minX = worldMinX - padX;
  const maxX = worldMaxX + padX;
  const minY = worldMinY - padY;
  const maxY = worldMaxY + padY;

  const clampX = (v: number) => Math.min(maxX, Math.max(minX, v));
  const clampY = (v: number) => Math.min(maxY, Math.max(minY, v));
  const centerX = clampX(cam.centerX);
  const targetCenterX = clampX(cam.targetCenterX);
  const centerY = clampY(cam.centerY);
  const targetCenterY = clampY(cam.targetCenterY);

  if (
    centerX === cam.centerX &&
    targetCenterX === cam.targetCenterX &&
    centerY === cam.centerY &&
    targetCenterY === cam.targetCenterY
  ) {
    return cam;
  }
  return { ...cam, centerX, targetCenterX, centerY, targetCenterY };
}

export function computeWheelZoomFactor(deltaY: number, deltaMode = 0, ctrlKey = false): number {
  if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 0.01) return 1;
  let normalized = deltaY;
  if (deltaMode === 1) normalized *= 16;
  else if (deltaMode === 2) normalized *= 400;
  const sensitivity = ctrlKey ? 0.0045 : 0.0014;
  return Math.min(1.55, Math.max(0.65, Math.exp(-normalized * sensitivity)));
}

export function getSemanticLod(zoom: number): SemanticLod {
  if (zoom < 0.78) return 'far';
  if (zoom < 1.55) return 'mid';
  return 'near';
}

export function screenToWorld(
  cam: CameraState,
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number
): { wx: number; wy: number } {
  return {
    wx: cam.centerX + (screenX - viewportW / 2) / cam.zoom,
    wy: cam.centerY + (screenY - viewportH / 2) / cam.zoom
  };
}

export function worldToScreen(
  cam: CameraState,
  wx: number,
  wy: number,
  viewportW: number,
  viewportH: number
): { sx: number; sy: number } {
  return {
    sx: (wx - cam.centerX) * cam.zoom + viewportW / 2,
    sy: (wy - cam.centerY) * cam.zoom + viewportH / 2
  };
}

export function zoomAtScreenPoint(
  cam: CameraState,
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number,
  factor: number,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM,
  layout?: WorldLayout | null
): CameraState {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return cam;
  const before = screenToWorld(cam, screenX, screenY, viewportW, viewportH);
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, cam.zoom * factor));
  if (nextZoom === cam.zoom && cam.targetZoom === cam.zoom) {
    return cam;
  }
  const nextCenterX = before.wx - (screenX - viewportW / 2) / nextZoom;
  const nextCenterY = before.wy - (screenY - viewportH / 2) / nextZoom;
  return clampCameraToLayout(
    {
      centerX: nextCenterX,
      centerY: nextCenterY,
      zoom: nextZoom,
      targetCenterX: nextCenterX,
      targetCenterY: nextCenterY,
      targetZoom: nextZoom
    },
    layout
  );
}

export function panCameraByScreenDelta(
  cam: CameraState,
  dxScreen: number,
  dyScreen: number,
  layout?: WorldLayout | null
): CameraState {
  if (dxScreen === 0 && dyScreen === 0) return cam;
  const nx = cam.centerX - dxScreen / cam.zoom;
  const ny = cam.centerY - dyScreen / cam.zoom;
  return clampCameraToLayout(
    {
      ...cam,
      centerX: nx,
      centerY: ny,
      targetCenterX: nx,
      targetCenterY: ny,
      targetZoom: cam.zoom
    },
    layout
  );
}

export function focusWorldPoint(cam: CameraState, wx: number, wy: number, targetZoom?: number): CameraState {
  return {
    ...cam,
    targetCenterX: wx,
    targetCenterY: wy,
    targetZoom: targetZoom !== undefined ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, targetZoom)) : cam.targetZoom
  };
}

export function stepCamera(cam: CameraState, dtSec: number, reducedMotion: boolean): CameraState {
  if (
    cam.centerX === cam.targetCenterX &&
    cam.centerY === cam.targetCenterY &&
    cam.zoom === cam.targetZoom
  ) {
    return cam;
  }
  if (reducedMotion) {
    return {
      ...cam,
      centerX: cam.targetCenterX,
      centerY: cam.targetCenterY,
      zoom: cam.targetZoom
    };
  }
  const dt = Math.min(0.1, Math.max(0, dtSec));
  const alpha = Math.min(1, dt * 10);
  const dx = cam.targetCenterX - cam.centerX;
  const dy = cam.targetCenterY - cam.centerY;
  const dz = cam.targetZoom - cam.zoom;
  if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05 && Math.abs(dz) < 0.001) {
    return { ...cam, centerX: cam.targetCenterX, centerY: cam.targetCenterY, zoom: cam.targetZoom };
  }
  return {
    ...cam,
    centerX: cam.centerX + dx * alpha,
    centerY: cam.centerY + dy * alpha,
    zoom: cam.zoom + dz * alpha
  };
}
