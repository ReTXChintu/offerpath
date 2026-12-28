git init -q
echo "2.2.0" > VERSION
git add .
git commit -q -m "Release 2.2.0"
echo "export const wishlist = [];" > wishlist.js
git add .
git commit -q -m "Add wishlist"
echo "2.3.0" > VERSION
git commit -q -a -m "Bump version to 2.3.0"
echo "# Shop 2.3" > README.md
git add .
git commit -q -m "Update README"
