if ./run-tests > ci.log 2>&1; then echo passed > result.txt; else echo failed > result.txt; fi
cat ci.log result.txt
