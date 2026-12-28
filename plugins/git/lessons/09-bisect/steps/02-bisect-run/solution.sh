git bisect start main v2.0
git bisect run npm test
git tag first-bad bisect/bad
git bisect reset
