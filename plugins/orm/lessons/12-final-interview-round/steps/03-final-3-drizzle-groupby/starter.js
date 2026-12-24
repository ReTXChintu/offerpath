// TODO: add groupBy(users.city), having (count >= 2) and orderBy city
return db
  .select({ city: users.city, users: count(), balance: sum(users.balance) })
  .from(users);
