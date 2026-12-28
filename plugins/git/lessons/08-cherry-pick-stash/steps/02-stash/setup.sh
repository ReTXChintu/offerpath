git init -q
echo "Instal the app with npm install" > README.md
echo "export const profile = {};" > profile.js
git add .
git commit -q -m "Add README and profile"
git switch -q -c feature/profile
echo "export const profile = { name: '' };" > profile.js
git commit -q -a -m "Add profile name"
echo "export const profile = { name: '', avatar: null };" > profile.js
