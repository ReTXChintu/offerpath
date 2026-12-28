function isValid(s) {
  let rest = s.replace(/[^()[\]{}]/g, '');
  let before;
  do {
    before = rest;
    rest = rest.replace(/\(\)|\[\]|\{\}/g, '');
  } while (rest !== before);
  return rest === '';
}
