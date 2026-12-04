// Role: gravity, velocity, AABB collisions (T-13)

export type Rect = { x: number; y: number; width: number; height: number };

// T-13: small AABB collision engine; axes are resolved separately.
// Clean collision helpers for the runner.
export function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

// Swept axis-aligned collision: first X/Y entry time from 0 to 1.
export function sweptAabb(previous: Rect, current: Rect, rect: Rect) {
  const dx = current.x - previous.x;
  const dy = current.y - previous.y;
  let xEntry = -Infinity;
  let xExit = Infinity;
  let yEntry = -Infinity;
  let yExit = Infinity;

  if (dx === 0) {
    if (current.x + current.width <= rect.x || current.x >= rect.x + rect.width) return null;
  } else {
    const tx1 = (rect.x - (previous.x + previous.width)) / dx;
    const tx2 = (rect.x + rect.width - previous.x) / dx;
    xEntry = Math.min(tx1, tx2);
    xExit = Math.max(tx1, tx2);
  }

  if (dy === 0) {
    if (current.y + current.height <= rect.y || current.y >= rect.y + rect.height) return null;
  } else {
    const ty1 = (rect.y - (previous.y + previous.height)) / dy;
    const ty2 = (rect.y + rect.height - previous.y) / dy;
    yEntry = Math.min(ty1, ty2);
    yExit = Math.max(ty1, ty2);
  }

  const entry = Math.max(xEntry, yEntry);
  const exit = Math.min(xExit, yExit);
  if (entry > exit || exit < 0 || entry > 1) return null;
  return { time: Math.max(0, entry), normalX: dx !== 0 && xEntry > yEntry ? Math.sign(dx) : 0, normalY: dy !== 0 && yEntry > xEntry ? Math.sign(dy) : 0 };
}
