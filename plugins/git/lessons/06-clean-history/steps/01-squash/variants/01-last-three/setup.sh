git init -q
echo "# Billing" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/invoices
echo "export const invoice = (id) => ({ id, lines: [] });" > invoice.js
git add .
git commit -q -m "Add invoice model"
echo "export const pdf = () => '';" > pdf.js
git add .
git commit -q -m "wip pdf"
echo "export const pdf = (inv) => 'PDF ' + inv.id;" > pdf.js
git commit -q -a -m "pdf works"
echo "export const MARGIN_MM = 12;" > margins.js
git add .
git commit -q -m "fix pdf margins"
