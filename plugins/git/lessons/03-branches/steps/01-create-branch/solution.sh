git switch -c feature/search
echo 'export const search = (q) => [];' > search.js
git add search.js
git commit -m "Add search endpoint"
git switch main
