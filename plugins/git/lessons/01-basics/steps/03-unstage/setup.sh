git init -q
mkdir src
echo "export const price = (n) => n;" > src/price.js
git add .
git commit -q -m "Add price helper"
echo "export const price = (n) => Math.round(n * 100) / 100;" > src/price.js
echo "DEBUG 10:42 price(9.999) = 9.999" > debug.log
git add .
