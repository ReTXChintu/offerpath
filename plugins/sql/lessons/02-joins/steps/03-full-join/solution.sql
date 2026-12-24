SELECT c.name AS category, p.name AS product
FROM categories c
FULL JOIN products p ON p.category_id = c.id
WHERE c.id IS NULL OR p.id IS NULL;
