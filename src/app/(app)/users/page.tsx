import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userWithRole, requireUser } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { CreateUserForm, UserRow, type RepOption, type UserRowData } from "./user-forms";

export default async function UsersPage() {
  const me = await requireUser();
  const t = await getTranslations();
  if (!(await userWithRole(["admin"]))) {
    return (
      <section>
        <h1 className="text-2xl font-semibold">{t("common.noAccess")}</h1>
        <p className="text-muted-foreground mt-2">{t("common.noAccessBody")}</p>
      </section>
    );
  }

  const supabase = await createClient();
  const [{ data: profiles }, { data: reps }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, rep_id, active, created_at")
      .order("created_at"),
    supabase.from("reps").select("id, code").eq("active", true).order("code"),
  ]);

  // e-mail addresses live in auth.users: only reachable with the secret key (server side)
  const admin = createAdminClient();
  const { data: authUsers } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const emailById = new Map((authUsers?.users ?? []).map((u) => [u.id, u.email ?? ""]));

  const rows: UserRowData[] = (profiles ?? []).map((p) => ({
    id: p.id,
    email: emailById.get(p.id) ?? "",
    fullName: p.full_name,
    role: p.role,
    repId: p.rep_id,
    active: p.active,
    isMe: p.id === me.id,
  }));
  const repOptions: RepOption[] = reps ?? [];

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("users.title")}</h1>
        <p className="text-muted-foreground">{t("users.subtitle")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("users.create")}</CardTitle>
        </CardHeader>
        <CardContent>
          <CreateUserForm reps={repOptions} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("users.list")}</CardTitle>
        </CardHeader>
        <CardContent tabIndex={0} className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left">
              <tr>
                <th className="p-2 font-medium">{t("users.email")}</th>
                <th className="p-2 font-medium">{t("users.fullName")}</th>
                <th className="p-2 font-medium">{t("users.role")}</th>
                <th className="p-2 font-medium">{t("users.rep")}</th>
                <th className="p-2 font-medium">{t("users.status")}</th>
                <th className="p-2 font-medium">{t("users.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <UserRow key={u.id} user={u} reps={repOptions} />
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </section>
  );
}
