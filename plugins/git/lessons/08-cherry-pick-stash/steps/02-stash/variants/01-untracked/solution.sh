git stash push -u -m "cart total wip"
git switch main
echo "1.0.1" > VERSION
git commit -am "Bump version to 1.0.1"
git switch feature/cart
git stash pop
