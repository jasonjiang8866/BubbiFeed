type Rect = { x: number; y: number; width: number; height: number };

export function bedsideSplit(fold: Rect | undefined, width: number, height: number) {
  if (!fold || fold.width === fold.height) return null;
  const across = fold.height > fold.width;
  const start = across ? fold.x : fold.y;
  const gap = across ? fold.width : fold.height;
  const available = across ? width : height;
  if (start <= 0 || start + gap >= available) return null;
  return { across, start, gap };
}
