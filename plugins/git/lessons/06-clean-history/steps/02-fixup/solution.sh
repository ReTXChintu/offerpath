echo '<form id="login" method="post"></form>' > login.html
git add login.html
git commit --fixup=HEAD~2
git rebase --autosquash main
git log --oneline
