SELECT city, COUNT(*) AS customers, MIN(signup_date) AS first_signup
FROM customers
GROUP BY city;
