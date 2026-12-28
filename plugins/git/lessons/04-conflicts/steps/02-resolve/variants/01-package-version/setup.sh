git init -q
cat > deps.txt <<'EOF'
express 4.21
zod 3.23
pino 9.6
EOF
git add .
git commit -q -m "Add dependency list"
git switch -q -c feature/upgrade-express
cat > deps.txt <<'EOF'
express 5.1
zod 3.24
pino 9.6
EOF
git commit -q -a -m "Upgrade express to 5"
git switch -q main
cat > deps.txt <<'EOF'
express 4.21
zod 3.25
pino 9.6
EOF
git commit -q -a -m "Upgrade zod"
