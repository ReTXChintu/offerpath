git init -q
echo "# Auth" > README.md
git add .
git commit -q -m "Add README"
git switch -q -c feature/login
echo "<form id=\"login\"></form>" > login.html
git add .
git commit -q -m "Add login form"
echo "<a href=\"/reset\">Forgot password?</a>" > reset.html
git add .
git commit -q -m "Add password reset"
echo "<input type=\"checkbox\" name=\"remember\">" > remember.html
git add .
git commit -q -m "Add remember me"
