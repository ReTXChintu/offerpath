head -3 access.log
grep -cE '" 5[0-9]{2} ' access.log > errors.txt
cat errors.txt
