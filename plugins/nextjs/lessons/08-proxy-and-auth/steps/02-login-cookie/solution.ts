// ==== file: app/exercises/19-auth/actions.ts ====
"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function login(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim();
  if (!username) return;
  // Demo: a plain value. Real apps store a signed/encrypted session token.
  (await cookies()).set("session", username, {
    httpOnly: true, // JS in the browser cannot read it
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60, // 1 hour
  });
  redirect("/exercises/19-auth/account"); // 303 inside a Server Action
}

export async function logout() {
  (await cookies()).delete("session");
  redirect("/exercises/19-auth/login");
}
