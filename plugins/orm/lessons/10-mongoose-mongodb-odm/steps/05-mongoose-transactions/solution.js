async function transfer(fromEmail, toEmail, amount) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await User.updateOne({ email: toEmail }, { $inc: { balance: amount } }, { session });
      const r = await User.updateOne(
        { email: fromEmail, balance: { $gte: amount } },
        { $inc: { balance: -amount } },
        { session },
      );
      if (r.modifiedCount === 0) throw new Error('Not enough money'); // -> abort + rethrow
    });
  } finally {
    await session.endSession();
  }
}

const results = [];
for (const [from, to, amount] of [
  ['ravi@example.com', 'asha@example.com', 400],
  ['meera@example.com', 'kiran@example.com', 50],
]) {
  try { await transfer(from, to, amount); results.push('ok'); }
  catch (e) { results.push('failed: ' + e.message); }
}
return results;
