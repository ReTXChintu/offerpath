git init -q --bare ../origin.git
git init -q
git remote add origin ../origin.git
echo "export const price = (p) => p;" > price.js
git add .
git commit -q -m "Add price helper"
echo "export const price = (p) => p * 100;" > price.js
git commit -q -a -m "Switch prices to cents"
echo "export const history = [];" > history.js
git add .
git commit -q -m "Add order history"
git push -q origin main
