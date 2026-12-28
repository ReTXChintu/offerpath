git init -q --bare ../origin.git
git init -q
git remote add origin ../origin.git
echo "FREE_SHIPPING_FROM=999" > shipping.env
git add .
git commit -q -m "Add shipping settings"
echo "FREE_SHIPPING_FROM=99" > shipping.env
git commit -q -a -m "Lower the free shipping limit"
echo "export const wishlist = [];" > wishlist.js
git add .
git commit -q -m "Add wishlist"
echo "export const reviews = [];" > reviews.js
git add .
git commit -q -m "Add reviews"
git push -q origin main
