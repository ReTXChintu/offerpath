git init -q
cat > settings.env <<'EOF'
PORT=3000
TIMEOUT=30
LOG_LEVEL=info
EOF
git add .
git commit -q -m "Add settings"
git switch -q -c feature/retries
cat > settings.env <<'EOF'
PORT=3000
TIMEOUT=45
RETRIES=3
LOG_LEVEL=info
EOF
git commit -q -a -m "Add retries and a shorter timeout"
git switch -q main
cat > settings.env <<'EOF'
PORT=3000
TIMEOUT=60
LOG_LEVEL=info
EOF
git commit -q -a -m "Raise timeout to 60 seconds"
