import { TILE_SIZE, type CameraState, type WorldLayout } from './model.ts';

export type SemanticLod = 'far' | 'mid' | 'near';

export function createInitialCamera(layout: WorldLayout, viewportW: number, viewportH: number): CameraState {
  const cx = ((layout.bounds.minX + layout.bounds.maxX + 1) * TILE_SIZE) / 2;
  const cy = ((layout.bounds.minY + layout.bounds.maxY + 1) * TILE_SIZE) / 2;
  const worldW = Math.max(160, layout.bounds.width * TILE_SIZE);
  const worldH = Math.max(160, layout.bounds.height * TILE_SIZE);
  const fit = Math.min(2.0, Math.max(0.45, Math.min((viewportW * 0.86) / worldW, (viewportH * 0.82) / worldH)));
  return {
    centerX: cx,
    centerY: cy,
    zoom: fit,
    targetCenterX: cx,
    targetCenterY: cy,
    targetZoom: fit
  };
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
  minZoom = 0.35,
  maxZoom = 4.0
): CameraState {
  const before = screenToWorld(cam, screenX, screenY, viewportW, viewportH);
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, cam.zoom * factor));
  const nextCenterX = before.wx - (screenX - viewportW / 2) / nextZoom;
  const nextCenterY = before.wy - (screenY - viewportH / 2) / nextZoom;
  return {
    centerX: nextCenterX,
    centerY: nextCenterY,
    zoom: nextZoom,
    targetCenterX: nextCenterX,
    targetCenterY: nextCenterY,
    targetZoom: nextZoom
  };
}

export function panCameraByScreenDelta(cam: CameraState, dxScreen: number, dyScreen: number): CameraState {
  const nx = cam.centerX - dxScreen / cam.zoom;
  const ny = cam.centerY - dyScreen / cam.zoom;
  return {
    ...cam,
    centerX: nx,
    centerY: ny,
    targetCenterX: nx,
    targetCenterY: ny
  };
}

export function focusWorldPoint(cam: CameraState, wx: number, wy: number, targetZoom?: number): CameraState {
  return {
    ...cam,
    targetCenterX: wx,
    targetCenterY: wy,
    targetZoom: targetZoom !== undefined ? Math.min(4.0, Math.max(0.35, targetZoom)) : cam.targetZoom
  };
}

export function stepCamera(cam: CameraState, dtSec: number, reducedMotion: boolean): CameraState {
  if (reducedMotion) {
    return {
      ...cam,
      centerX: cam.targetCenterX,
      centerY: cam.targetCenterY,
      zoom: cam.targetZoom
    };
  }
  const alpha = Math.min(1, dtSec * 10);
  const dx = cam.targetCenterX - cam.centerX;
  const dy = cam.targetCenterY - cam.centerY;
  const dz = cam.targetZoom - cam.zoom;
  if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1 && Math.abs(dz) < 0.002) {
    return { ...cam, centerX: cam.targetCenterX, centerY: cam.targetCenterY, zoom: cam.targetZoom };
  }
  return {
    ...cam,
    centerX: cam.centerX + dx * alpha,
    centerY: cam.centerY + dy * alpha,
    zoom: cam.zoom + dz * alpha
  };
}
