git merge feature/retries
cat settings.env
cat > settings.env <<'EOF'
PORT=3000
TIMEOUT=60
RETRIES=3
LOG_LEVEL=info
EOF
git add settings.env
git commit --no-edit
