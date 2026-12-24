return db
  .select({ city: users.city, users: count(), balance: sum(users.balance).mapWith(Number) })
  .from(users)
  .groupBy(users.city)
  .having(gte(count(), 2))
  .orderBy(asc(users.city));
