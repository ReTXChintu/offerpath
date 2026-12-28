git init -q
echo "# Reports" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/export
echo "export const toCsv = () => '';" > csv.js
git add .
git commit -q -m "Add CSV export"
echo "export const toXlsx = () => null;" > xlsx.js
git add .
git commit -q -m "Add Excel export"
git switch -q main
git branch -q -D feature/export
