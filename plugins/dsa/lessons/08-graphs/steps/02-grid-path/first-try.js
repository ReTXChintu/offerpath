// grid is an array of strings: '.' is open, '#' is a wall.
function shortestPath(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  if (grid[0][0] === '#' || grid[rows - 1][cols - 1] === '#') return -1;
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(Infinity));
  dist[0][0] = 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === '#') continue;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const d = dist[r + dr]?.[c + dc];
          if (d !== undefined && d + 1 < dist[r][c]) {
            dist[r][c] = d + 1;
            changed = true;
          }
        }
      }
    }
  }
  const d = dist[rows - 1][cols - 1];
  return d === Infinity ? -1 : d;
}
