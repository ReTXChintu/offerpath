function flatten(arr, depth = Infinity) {
  const out = [];
  for (const item of arr) out.push(item);
  return out;
}
