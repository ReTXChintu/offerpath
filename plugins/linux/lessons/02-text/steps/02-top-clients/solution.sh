head -3 access.log
cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head -3 > top.txt
cat top.txt
