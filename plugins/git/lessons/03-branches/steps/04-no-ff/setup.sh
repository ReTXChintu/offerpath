git init -q
echo "# Shop" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/cart
echo "export const cart = [];" > cart.js
git add .
git commit -q -m "Add cart store"
echo "export const addToCart = (cart, item) => [...cart, item];" >> cart.js
git commit -q -a -m "Add item to cart"
git switch -q main
