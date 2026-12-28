git init -q --bare ../origin.git
git init -q
git remote add origin ../origin.git
echo "2.4.0" > VERSION
git add .
git commit -q -m "Release 2.4.0"
git switch -q -c release/2.4
git push -q origin main release/2.4
echo "2.4.1" > VERSION
git commit -q -a -m "Bump version to 2.4.1"
echo "export const total = (cart) => (cart.items ?? []).length;" > cart.js
git add .
git commit -q -m "Fix crash on empty cart"
