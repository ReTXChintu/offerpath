SELECT id, title
FROM articles
WHERE (title LIKE '%index%' OR body LIKE '%index%')
  AND title NOT LIKE '%postgres%' AND body NOT LIKE '%postgres%';
