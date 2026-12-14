import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth/dal";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <AppShell user={{ email: user.email, fullName: user.fullName, role: user.role }}>
      {children}
    </AppShell>
  );
}
