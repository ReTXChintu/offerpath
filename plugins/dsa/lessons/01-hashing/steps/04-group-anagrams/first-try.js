function groupAnagrams(words) {
  const sorted = (w) => [...w].sort().join('');
  const groups = [];
  for (const word of words) {
    const group = groups.find((g) => sorted(g[0]) === sorted(word));
    if (group) group.push(word);
    else groups.push([word]);
  }
  return groups;
}
