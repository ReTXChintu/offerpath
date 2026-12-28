git merge feature/upgrade-express
cat > deps.txt <<'EOF'
express 5.1
zod 3.25
pino 9.6
EOF
git add deps.txt
git commit --no-edit
