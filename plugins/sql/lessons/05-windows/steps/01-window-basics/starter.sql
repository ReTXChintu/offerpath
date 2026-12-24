SELECT department, ROUND(AVG(salary), 2) AS dept_avg
FROM employees
GROUP BY department;
