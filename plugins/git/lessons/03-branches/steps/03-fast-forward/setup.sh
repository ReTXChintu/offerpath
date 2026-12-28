git init -q
echo "# Shop" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/profile
echo "export const profile = {};" > profile.js
git add .
git commit -q -m "Add profile model"
echo "export const avatar = (u) => u.avatarUrl;" > avatar.js
git add .
git commit -q -m "Add avatar helper"
git switch -q main
