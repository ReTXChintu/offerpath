git stash push -m "profile avatar wip"
git switch main
echo "Install the app with npm install" > README.md
git commit -am "Fix typo in README"
git switch feature/profile
git stash pop
