function lineAt(lines, time) {
  const line = lines.find((l) => l.start <= time && time < l.end);
  return line ? line.text : null;
}
