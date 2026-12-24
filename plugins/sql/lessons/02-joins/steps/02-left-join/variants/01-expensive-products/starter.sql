SELECT c.name AS category, COUNT(p.id) AS expensive
FROM categories c
LEFT JOIN products p ON p.category_id = c.id
WHERE p.price > 100
GROUP BY c.name;
