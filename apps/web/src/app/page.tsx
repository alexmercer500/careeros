import { redirect } from "next/navigation";
import { getSessionView } from "@/lib/api";

export default async function RootPage() {
  const session = await getSessionView();
  redirect(session ? "/overview" : "/login");
}
