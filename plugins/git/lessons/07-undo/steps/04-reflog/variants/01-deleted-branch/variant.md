You switched from `feature/export` to `main` and deleted the branch with `git branch -D feature/export` before it was merged. Its two commits seem gone.

Find its last commit ("Add Excel export") with `git reflog` and create the branch **`feature/export`** again, pointing at it.
