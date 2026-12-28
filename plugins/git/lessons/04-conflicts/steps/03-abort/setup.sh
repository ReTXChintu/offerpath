git init -q
echo "--primary: #1d4ed8;" > theme.css
echo "dark: false" > theme.yml
git add .
git commit -q -m "Add theme"
git switch -q -c feature/theme
echo "--primary: #9333ea;" > theme.css
echo "dark: true" > theme.yml
git commit -q -a -m "Purple theme (old draft)"
git switch -q main
git switch -q -c feature/theme-v2
echo "--accent: #f59e0b;" > accent.css
git add .
git commit -q -m "Add accent colour"
git switch -q main
echo "--primary: #0f766e;" > theme.css
echo "dark: auto" > theme.yml
git commit -q -a -m "Teal theme"
! git merge feature/theme
