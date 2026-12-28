1. Create the bucket `op-s3-reports`.
2. Put three CSV objects with `ContentType: 'text/csv'`: `reports/jan.csv` = `month,total\njan,100`, `reports/feb.csv` = `month,total\nfeb,250`, `tmp/draft.csv` = `draft`.
3. Delete `tmp/draft.csv`.
4. Read `reports/feb.csv` back.
5. **Return** `{ keys, feb }`: the keys under `reports/` (an array) and the text of `reports/feb.csv`.
