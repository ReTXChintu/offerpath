git init -q
echo "export const redirectTo = '/home';" > login.js
echo "export const SESSION_MIN = 5;" > session.js
git add .
git commit -q -m "Add login and sessions"
git branch release/3.0
echo "export const redirectTo = '/dashboard';" > login.js
git commit -q -a -m "Fix login redirect"
echo "export const chat = {};" > chat.js
git add .
git commit -q -m "Add chat widget"
echo "export const SESSION_MIN = 30;" > session.js
git commit -q -a -m "Fix session expiry"
