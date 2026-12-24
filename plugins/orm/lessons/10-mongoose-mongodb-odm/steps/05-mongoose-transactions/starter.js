async function transfer(fromEmail, toEmail, amount) {
  // TODO: const session = await mongoose.startSession();
  // TODO: wrap both updates in session.withTransaction(async () => { ... })
  // TODO: pass { session } as the 3rd argument of BOTH updateOne calls
  // TODO: end the session in a finally block
  await User.updateOne({ email: toEmail }, { $inc: { balance: amount } });
  const r = await User.updateOne(
    { email: fromEmail, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
  );
  if (r.modifiedCount === 0) throw new Error('Not enough money');
}

const results = [];
for (const [from, to, amount] of [
  ['ravi@example.com', 'asha@example.com', 400],  // must fail and roll back
  ['meera@example.com', 'kiran@example.com', 50], // must succeed
]) {
  try { await transfer(from, to, amount); results.push('ok'); }
  catch (e) { results.push('failed: ' + e.message); }
}
return results;
