WITH g AS (
  SELECT user_id,
         login_date - ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY login_date)::int AS grp
  FROM logins
),
streaks AS (
  SELECT user_id, grp, COUNT(*) AS len
  FROM g
  GROUP BY user_id, grp
)
SELECT user_id, MAX(len) AS longest_streak
FROM streaks
GROUP BY user_id;
