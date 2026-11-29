type Rect = { x: number; y: number; width: number; height: number };

export function bedsideSplit(fold: Rect | undefined, width: number, height: number) {
  if (!fold || fold.width === fold.height) return null;
  const across = fold.height > fold.width;
  const start = across ? fold.x : fold.y;
  const gap = across ? fold.width : fold.height;
  const available = across ? width : height;
  // During rotation a previously measured fold may clip one pane to a sliver.
  // Each pane needs room for at least a pair of touch targets.
  const minimumPane = across ? 180 : 100;
  if (start < minimumPane || available - start - gap < minimumPane) return null;
  return { across, start, gap };
}
