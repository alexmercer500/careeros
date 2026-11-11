import { redirect } from "next/navigation";
import { getSessionView } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await getSessionView();

  if (!session) {
    redirect("/login");
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Read-only account facts for this phase.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Identity is managed by Better Auth.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-border text-sm">
            <Row label="Email" value={session.user.email} />
            <Row label="Workspace" value={session.workspace.name} />
            <Row label="Role" value={session.workspace.role} />
            <Row label="Workspace ID" value={session.workspace.id} mono />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Workspace administration</CardTitle>
            <Badge variant="warning">Planned</Badge>
          </div>
          <CardDescription>
            Inviting members, changing roles, quotas, billing, and account deletion are Phase 7.
            The database is already multi-tenant, so nothing here needs to be retrofitted.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-xs" : undefined}>{value}</dd>
    </div>
  );
}
