"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getAdminSession } from "@/lib/admin/auth";
import type { ActionResult } from "@/app/admin/surveys/actions";

/**
 * Deleting a submitted application.
 *
 * This is the one destructive action in the dashboard that removes somebody's
 * own words, so it is deliberately narrow:
 *
 *   - only an owner/admin may do it; a read-only role is refused
 *   - the caller must confirm by typing the applicant's email, so a stray
 *     click cannot destroy an application
 *   - the answers go with it, by `answers.response_id ON DELETE CASCADE`
 *
 * There is no undo. RLS allows the delete (`survey_responses_admin_delete`,
 * gated on `can_manage_surveys()`), so an unprivileged caller gets zero rows
 * affected rather than an error — which is why the result is verified below
 * instead of being assumed.
 */

const deleteSchema = z.object({
  responseId: z.string().uuid(),
  /** Typed by the admin; must match the stored email exactly. */
  confirmEmail: z.string().trim().min(1),
});

export async function deleteResponse(formData: FormData): Promise<ActionResult> {
  const session = await getAdminSession();
  if (!session) return { ok: false, error: "You are not signed in as an administrator." };
  if (!session.canManage) {
    return { ok: false, error: "Your role is read-only. Ask an owner to delete an application." };
  }

  const parsed = deleteSchema.safeParse({
    responseId: formData.get("responseId"),
    confirmEmail: formData.get("confirmEmail"),
  });
  if (!parsed.success) {
    return { ok: false, error: "Type the applicant's email address to confirm." };
  }

  const { responseId, confirmEmail } = parsed.data;
  const supabase = await createServerSupabase();

  // Read it first: to check the confirmation against the real email, and to
  // report what was deleted afterwards.
  const { data: response, error: loadError } = await supabase
    .from("survey_responses")
    .select("id, email, full_name")
    .eq("id", responseId)
    .maybeSingle();

  if (loadError) return { ok: false, error: loadError.message };
  if (!response) return { ok: false, error: "That application no longer exists." };

  if (confirmEmail.toLowerCase() !== response.email.toLowerCase()) {
    return {
      ok: false,
      error: "That email does not match this application. Nothing was deleted.",
    };
  }

  const { count: answerCount } = await supabase
    .from("answers")
    .select("*", { count: "exact", head: true })
    .eq("response_id", responseId);

  const { error: deleteError, count } = await supabase
    .from("survey_responses")
    .delete({ count: "exact" })
    .eq("id", responseId);

  if (deleteError) return { ok: false, error: deleteError.message };

  // RLS denies by filtering, not by erroring, so "no error" is not "deleted".
  if (!count) {
    return {
      ok: false,
      error: "The application was not deleted. Your account may not have permission.",
    };
  }

  revalidatePath("/admin/responses");
  revalidatePath("/admin");
  revalidatePath("/admin/analytics");

  return {
    ok: true,
    message: `Deleted the application from ${response.email}${
      answerCount ? ` and its ${answerCount} answer${answerCount === 1 ? "" : "s"}` : ""
    }.`,
  };
}
