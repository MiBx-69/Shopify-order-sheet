import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AdminApp from "@/components/AdminApp";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?denied=1");
  if (user.role !== "admin") redirect("/");
  return <AdminApp />;
}
