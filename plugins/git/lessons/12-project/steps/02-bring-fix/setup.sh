git init -q --bare ../origin.git
git init -q
git remote add origin ../origin.git
echo "2.4.0" > VERSION
echo "export const total = (cart) => cart.items.reduce((s, i) => s + i.price, 0);" > cart.js
git add .
git commit -q -m "Release 2.4.0"
git branch release/2.4
echo "export const giftCard = (code) => code.length === 12;" > gift-card.js
git add .
git commit -q -m "Add gift cards"
author "Ravi Kumar" ravi@example.com
echo "export const total = (cart) => (cart.items ?? []).reduce((s, i) => s + i.price, 0);" > cart.js
git commit -q -a -m "Fix crash on empty cart"
author "You" you@example.com
git push -q origin main release/2.4
git switch -q release/2.4
echo "2.4.1" > VERSION
git commit -q -a -m "Bump version to 2.4.1"
git reset -q --hard HEAD~1
