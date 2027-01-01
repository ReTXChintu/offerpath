head -3 access.log
awk '$9 == 404 { print $7 }' access.log | sort | uniq -c | sort -rn | head -3 > missing.txt
cat missing.txt
