head -2 access.log
awk '{ sum[$7] += $NF; n[$7]++ } END { for (p in sum) printf "%.3f %s\n", sum[p] / n[p], p }' access.log | sort -rn > slow.txt
cat slow.txt
