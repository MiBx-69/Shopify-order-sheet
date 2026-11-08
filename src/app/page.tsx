import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import SheetApp from "@/components/SheetApp";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?denied=1");
  return <SheetApp user={{ name: user.full_name || user.email, email: user.email, role: user.role }} />;
}
