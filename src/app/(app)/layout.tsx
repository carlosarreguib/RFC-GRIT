import { AppShell } from "@/components/layout/app-shell";
import { QueryProvider } from "@/components/query-provider";
import { requireUser } from "@/lib/auth/dal";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ allowQuoteOnly: true });
  return (
    // the provider wraps the whole shell: the stock-alerts banner lives in it too
    <QueryProvider>
      <AppShell user={{ email: user.email, fullName: user.fullName, role: user.role }}>
        {children}
      </AppShell>
    </QueryProvider>
  );
}
