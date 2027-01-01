head -3 access.log
grep -c 500 access.log > errors.txt
cat errors.txt
