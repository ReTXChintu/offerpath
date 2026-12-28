git init -q
echo "export const checkout = () => {};" > checkout.js
git add .
git commit -q -m "Add checkout page"
echo "export const retry = (fn, n = 3) => fn();" > retry.js
git add .
git commit -q -m "Add payment retry"
git reset -q --hard HEAD~1
