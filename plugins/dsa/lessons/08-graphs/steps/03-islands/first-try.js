// grid is an array of strings: '1' is land, '0' is water.
function countIslands(grid) {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  let islands = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== '1') continue;
      // Explore the whole island again, and count it only from its first cell.
      const seen = new Set([r * cols + c]);
      const queue = [[r, c]];
      for (let i = 0; i < queue.length; i++) {
        const [y, x] = queue[i];
        for (const [ny, nx] of [[y + 1, x], [y - 1, x], [y, x + 1], [y, x - 1]]) {
          if (ny < 0 || nx < 0 || ny >= rows || nx >= cols || grid[ny][nx] !== '1') continue;
          const key = ny * cols + nx;
          if (seen.has(key)) continue;
          seen.add(key);
          queue.push([ny, nx]);
        }
      }
      const first = Math.min(...seen) === r * cols + c;
      if (first) islands++;
    }
  }
  return islands;
}
