// ==== file: app/exercises/19-auth/actions.ts ====
"use server";

// Exercise 19
// TODO login: read the "username" field (ignore an empty one), store it in an
//   HTTP-only cookie named "session" (sameSite lax, path /), then send the user
//   to /exercises/19-auth/account.
// TODO logout: delete the "session" cookie and send the user to /exercises/19-auth/login.

export async function login(formData: FormData) {}

export async function logout() {}
