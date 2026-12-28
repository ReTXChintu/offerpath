git init -q
echo "# Shop" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/search
echo "export const search = (items, q) => items;" > search.js
git add .
git commit -q -m "wip"
echo "export const search = (items, q) => items.filter((i) => i.name.includes(q));" > search.js
git commit -q -a -m "more wip"
echo "export const search = (items, q) => items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()));" > search.js
git commit -q -a -m "fix typo"
echo "test('finds a shoe', () => {});" > search.test.js
git add .
git commit -q -m "tests"
