// Project a point beyond the nose, not the camera's look-at point.
export function projectFlightAim(camera, point) {
  camera.updateMatrixWorld();
  point.project(camera);
  if (![point.x,point.y,point.z].every(Number.isFinite) ||
      point.z < -1 || point.z > 1 || Math.abs(point.x) > .98 || Math.abs(point.y) > .97) return null;
  return [(1+point.x)/2,(1-point.y)/2];
}
