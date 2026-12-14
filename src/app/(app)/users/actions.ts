"use server";

import { revalidatePath } from "next/cache";
import { userWithRole } from "@/lib/auth/dal";
import { createUserSchema, resetPasswordSchema, updateUserSchema } from "@/lib/auth/schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { TablesUpdate } from "@/types/database-helpers";

export type UserErrorCode =
  | "forbidden"
  | "invalidEmail"
  | "passwordShort"
  | "invalidRole"
  | "emailTaken"
  | "self"
  | "lastAdmin"
  | "notFound"
  | "generic";

export interface UserActionState {
  error?: UserErrorCode;
  success?: "created" | "updated" | "passwordReset";
}

/** Effectively "forever": Supabase bans are durations; `none` lifts the ban. */
const BAN_FOREVER = "876000h";

const emptyToUndefined = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? undefined : s;
};

function zodCode(issuePath: PropertyKey | undefined): UserErrorCode {
  switch (issuePath) {
    case "email":
      return "invalidEmail";
    case "password":
      return "passwordShort";
    case "role":
      return "invalidRole";
    default:
      return "generic";
  }
}

export async function createUser(
  _prev: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  if (!(await userWithRole(["admin"]))) return { error: "forbidden" };

  const parsed = createUserSchema.safeParse({
    email: emptyToUndefined(formData.get("email")),
    fullName: emptyToUndefined(formData.get("fullName")),
    password: String(formData.get("password") ?? ""),
    role: formData.get("role"),
    repId: emptyToUndefined(formData.get("repId")),
  });
  if (!parsed.success) return { error: zodCode(parsed.error.issues[0]?.path[0]) };
  const { email, fullName, password, role, repId } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    // GoTrue inserts the user first and sets app_metadata afterwards, so the DB trigger always
    // creates the profile as 'consulta'; the real role is written to the profile right below.
    app_metadata: { role },
    user_metadata: { full_name: fullName ?? null, must_change_password: true },
  });
  if (error || !data.user) {
    return {
      error: /already|registered|exists/i.test(error?.message ?? "") ? "emailTaken" : "generic",
    };
  }

  const { error: profileError } = await admin
    .from("profiles")
    .update({ full_name: fullName ?? null, rep_id: repId ?? null, role })
    .eq("id", data.user.id);
  if (profileError) return { error: "generic" };

  revalidatePath("/users");
  return { success: "created" };
}

export async function updateUser(
  _prev: UserActionState,
  input: { id: string; fullName?: string; role?: string; repId?: string | null; active?: boolean },
): Promise<UserActionState> {
  const me = await userWithRole(["admin"]);
  if (!me) return { error: "forbidden" };

  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) return { error: zodCode(parsed.error.issues[0]?.path[0]) };
  const { id, fullName, role, repId, active } = parsed.data;

  const supabase = await createClient(); // user session: RLS also enforces "admin only"
  const admin = createAdminClient();

  const { data: target } = await admin
    .from("profiles")
    .select("id, role, active")
    .eq("id", id)
    .maybeSingle();
  if (!target) return { error: "notFound" };

  const losesAdmin =
    target.role === "admin" && target.active && ((role && role !== "admin") || active === false);
  if (id === me.id && (losesAdmin || active === false || (role && role !== me.role))) {
    return { error: "self" };
  }
  if (losesAdmin) {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("active", true);
    if ((count ?? 0) <= 1) return { error: "lastAdmin" };
  }

  const patch: TablesUpdate<"profiles"> = {};
  if (fullName !== undefined) patch.full_name = fullName === "" ? null : fullName;
  if (role !== undefined) patch.role = role;
  if (repId !== undefined) patch.rep_id = repId;
  if (active !== undefined) patch.active = active;
  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from("profiles").update(patch).eq("id", id);
    if (error) return { error: "generic" };
  }

  if (active !== undefined) {
    // a disabled user can't refresh their session either
    const { error } = await admin.auth.admin.updateUserById(id, {
      ban_duration: active ? "none" : BAN_FOREVER,
    });
    if (error) return { error: "generic" };
  }

  revalidatePath("/users");
  return { success: "updated" };
}

export async function resetUserPassword(
  _prev: UserActionState,
  input: { id: string; password: string },
): Promise<UserActionState> {
  if (!(await userWithRole(["admin"]))) return { error: "forbidden" };
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return { error: zodCode(parsed.error.issues[0]?.path[0]) };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(parsed.data.id, {
    password: parsed.data.password,
    user_metadata: { must_change_password: true },
  });
  if (error) return { error: "generic" };
  return { success: "passwordReset" };
}
