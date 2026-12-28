git init -q
echo "# Shop API" > README.md
git add .
git commit -q -m "Add README"
echo "export const products = [];" > products.js
git add .
git commit -q -m "Add products list"
