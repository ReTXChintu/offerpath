cat > .gitignore <<'EOF'
.env
node_modules/
*.log
EOF
git rm --cached .env
git add .gitignore
git commit -m "Stop tracking .env"
git status
