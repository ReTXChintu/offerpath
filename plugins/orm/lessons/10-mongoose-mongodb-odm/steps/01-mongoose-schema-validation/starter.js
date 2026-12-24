let invalidFields = null;
let balanceMessage = null;
try {
  await User.create({ email: 'x@example.com', name: 'N', role: 'BOSS', balance: -5 });
} catch (err) {
  console.log(err.name); // ValidationError
  // TODO 1: invalidFields = sorted keys of err.errors
  // TODO 1: balanceMessage = the message of the balance error
}

let savedEmail = null;
// TODO 2: create Neha with email '  NEHA@Example.com ' and read back user.email

let duplicateCode = null;
// TODO 3: create a user with email 'ASHA@example.com', catch the error, keep err.code

return { invalidFields, balanceMessage, savedEmail, duplicateCode };
