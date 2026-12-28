git init -q
mkdir docs
cat > docs/setup.md <<'EOF'
# Setup
Install Node 18.
Run npm install.
EOF
git add .
git commit -q -m "Add setup guide"
git switch -q -c feature/docs
cat > docs/setup.md <<'EOF'
# Setup
Install Node 20 (LTS).
Run npm install.
EOF
git commit -q -a -m "Say which Node release to use"
echo "# FAQ" > docs/faq.md
git add .
git commit -q -m "Add FAQ page"
git switch -q main
cat > docs/setup.md <<'EOF'
# Setup
Install Node 22.
Run npm install.
EOF
git commit -q -a -m "Require Node 22"
