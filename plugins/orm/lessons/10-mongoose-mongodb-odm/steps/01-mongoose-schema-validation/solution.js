let invalidFields = null;
let balanceMessage = null;
try {
  await User.create({ email: 'x@example.com', name: 'N', role: 'BOSS', balance: -5 });
} catch (err) {
  console.log(err.name); // ValidationError
  invalidFields = Object.keys(err.errors).sort();
  balanceMessage = err.errors.balance.message;
}

const neha = await User.create({ email: '  NEHA@Example.com ', name: 'Neha', city: 'Pune' });
const savedEmail = neha.email; // 'neha@example.com'

let duplicateCode = null;
try {
  await User.create({ email: 'ASHA@example.com', name: 'Copy of Asha' });
} catch (err) {
  console.log(err.name, err.message.slice(0, 60)); // MongoServerError E11000 ...
  duplicateCode = err.code; // 11000
}

return { invalidFields, balanceMessage, savedEmail, duplicateCode };
