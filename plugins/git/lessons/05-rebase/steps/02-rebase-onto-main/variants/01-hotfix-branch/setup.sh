git init -q
echo "# Auth service" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c develop
git switch -q -c fix/login-timeout
echo "export const LOGIN_TIMEOUT_MS = 15000;" > timeout.js
git add .
git commit -q -m "Raise login timeout to 15 seconds"
git switch -q develop
echo "export const roles = ['admin', 'user'];" > roles.js
git add .
git commit -q -m "Add roles"
echo "export const audit = [];" > audit.js
git add .
git commit -q -m "Add audit log"
git switch -q main
