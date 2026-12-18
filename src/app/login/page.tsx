import { redirect } from "next/navigation";

import LoginForm from "@/components/login-form";
import { isAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isAuthenticated()) {
    redirect("/");
  }

  return <LoginForm />;
}
