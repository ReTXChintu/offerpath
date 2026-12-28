"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

// Already done for you: sets the demo cookie role=admin.
export async function loginAsAdmin() {
  (await cookies()).set("role", "admin", { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/exercises/27-final/admin");
}

export async function logoutAdmin() {
  (await cookies()).delete("role");
  redirect("/exercises/27-final/login");
}
