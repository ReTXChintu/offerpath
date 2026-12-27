function lineAt(lines, time) {
  let low = 0;
  let high = lines.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const line = lines[mid];
    if (time < line.start) high = mid - 1;
    else if (time >= line.end) low = mid + 1;
    else return line.text;
  }
  return null;
}
