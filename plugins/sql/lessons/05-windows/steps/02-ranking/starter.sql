SELECT name, salary,
       ROW_NUMBER() OVER (ORDER BY salary DESC) AS rnk
FROM employees
ORDER BY salary DESC, name;
