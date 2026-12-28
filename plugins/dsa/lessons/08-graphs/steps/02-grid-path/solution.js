// grid is an array of strings: '.' is open, '#' is a wall.
function shortestPath(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  if (grid[0][0] === '#' || grid[rows - 1][cols - 1] === '#') return -1;
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  dist[0][0] = 0;
  const queue = [[0, 0]];
  for (let head = 0; head < queue.length; head++) {
    const [r, c] = queue[head];
    if (r === rows - 1 && c === cols - 1) return dist[r][c];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      if (grid[nr][nc] === '#' || dist[nr][nc] !== -1) continue; // wall, or already reached
      dist[nr][nc] = dist[r][c] + 1; // mark when you add it, not when you take it out
      queue.push([nr, nc]);
    }
  }
  return -1;
}
