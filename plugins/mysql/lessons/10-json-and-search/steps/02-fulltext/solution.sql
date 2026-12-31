CREATE FULLTEXT INDEX ft_title_body ON articles (title, body);

SELECT id, title
FROM articles
WHERE MATCH (title, body) AGAINST ('+index -postgres' IN BOOLEAN MODE);
