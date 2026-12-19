import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getSessionView } from "@/lib/api";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSessionView();

  if (!session) {
    redirect("/login");
  }

  return (
    <AppShell
      userEmail={session.user.email}
      workspaceName={session.workspace.name}
      role={session.workspace.role}
    >
      {children}
    </AppShell>
  );
}
