import { redirect } from "next/navigation";

import Dashboard from "@/components/dashboard";
import { isAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!(await isAuthenticated())) {
    redirect("/login");
  }

  return <Dashboard />;
}
