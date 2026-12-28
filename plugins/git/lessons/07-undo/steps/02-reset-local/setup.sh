git init -q
echo "# Shop" > README.md
git add .
git commit -q -m "Add README"
echo "export const products = ['shoe', 'cap'];" > products.js
git add .
git commit -q -m "Add product list"
echo "export const cache = new Map();" > cache.js
git add .
git commit -q -m "Try a new cache layer"
echo "export const TTL_MS = 1;" >> cache.js
git commit -q -a -m "Tune the cache"
