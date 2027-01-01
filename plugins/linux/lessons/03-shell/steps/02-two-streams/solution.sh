./check-stock > stock.csv 2> warnings.txt
echo $? > code.txt
head stock.csv warnings.txt code.txt
