git bisect start
git bisect bad
git bisect good v1.0
npm test
git bisect good
npm test
git bisect bad
npm test
git bisect bad
git tag first-bad bisect/bad
git bisect reset
