git switch feature/docs
git rebase main
cat docs/setup.md
cat > docs/setup.md <<'EOF'
# Setup
Install Node 22 (LTS).
Run npm install.
EOF
git add docs/setup.md
git rebase --continue
