git init -q
echo "1.0.0" > VERSION
echo "export const cart = [];" > cart.js
git add .
git commit -q -m "Add cart"
git switch -q -c feature/cart
echo "export const cart = []; // total coming" > cart.js
git commit -q -a -m "Start cart total"
echo "export const cart = []; export const total = 0;" > cart.js
echo "export const coupon = (code) => code === 'SAVE10';" > coupon.js
