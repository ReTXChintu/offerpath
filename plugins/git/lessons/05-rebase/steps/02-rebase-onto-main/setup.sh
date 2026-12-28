git init -q
echo "# Shop" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/export
echo "export const toCsv = (rows) => rows.map((r) => r.join(',')).join('\n');" > export.js
git add .
git commit -q -m "Add CSV export"
echo "export const filename = () => 'orders.csv';" > filename.js
git add .
git commit -q -m "Name the export file"
git switch -q main
echo "export const orders = [];" > orders.js
git add .
git commit -q -m "Add orders store"
echo "node_modules/" > .gitignore
git add .
git commit -q -m "Ignore node_modules"
