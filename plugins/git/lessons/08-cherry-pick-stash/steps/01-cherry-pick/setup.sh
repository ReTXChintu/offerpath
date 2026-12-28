git init -q
echo "export const vat = (p) => p * 0.2;" > vat.js
echo "# Shop" > README.md
git add .
git commit -q -m "Add VAT helper"
git branch release/1.4
echo ":root { --bg: #000; }" > dark.css
git add .
git commit -q -m "Add dark mode"
echo "export const vat = (p) => Math.round(p * 0.2 * 100) / 100;" > vat.js
git commit -q -a -m "Fix VAT rounding"
echo "export const wishlist = [];" > wishlist.js
git add .
git commit -q -m "Add wishlist"
