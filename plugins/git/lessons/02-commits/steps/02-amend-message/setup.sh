git init -q
echo "export const total = (items) => items.reduce((s, i) => s + i.price, 0);" > invoice.js
git add .
git commit -q -m "Add invoice total"
echo "export const total = (items) => Math.round(items.reduce((s, i) => s + i.price, 0) * 100) / 100;" > invoice.js
git commit -q -a -m "fix stuff"
