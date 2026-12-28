git init -q
echo "export const withGst = (p) => Math.round(p * 1.18);" > price.js
git add .
git commit -q -m "Add price helper"
git tag v1.0
echo "# Shop" > README.md
git add .
git commit -q -m "Add README"
echo "export const inr = (n) => 'Rs ' + n;" > format.js
git add .
git commit -q -m "Add currency format"
echo "export const discount = (p, pct) => p - (p * pct) / 100;" > discount.js
git add .
git commit -q -m "Add discounts"
author "Priya Shah" priya@example.com
echo "export const withGst = (amount) => Math.round(amount * 1.81);" > price.js
git commit -q -a -m "Refactor price helpers"
author "Sam Lee" sam@example.com
echo "export const cartTotal = (items) => items.length;" > cart.js
git add .
git commit -q -m "Add cart totals"
echo "export const coupon = (code) => code === 'NEW10';" > coupon.js
git add .
git commit -q -m "Add coupon codes"
echo "# Shop (tested with npm test)" > README.md
git commit -q -a -m "Update README"
