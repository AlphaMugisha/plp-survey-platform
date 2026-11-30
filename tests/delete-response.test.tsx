/**
 * Deleting a submitted application.
 *
 * The only control in the dashboard that destroys somebody's own words. These
 * cover the gate in front of it and the guards behind it.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DeleteResponse } from "@/components/admin/delete-response";
import type { ActionResult } from "@/app/admin/surveys/actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const EMAIL = "applicant@example.org";

function renderControl({
  canManage = true,
  onDelete = async (): Promise<ActionResult> => ({ ok: true, message: "Deleted." }),
}: {
  canManage?: boolean;
  onDelete?: (formData: FormData) => Promise<ActionResult>;
} = {}) {
  return render(
    <DeleteResponse
      responseId="11111111-1111-1111-1111-111111111111"
      email={EMAIL}
      fullName="Kenny"
      answerCount={18}
      canManage={canManage}
      onDelete={onDelete}
    />,
  );
}

describe("who can see it", () => {
  it("offers deletion to a manager", () => {
    renderControl();
    expect(screen.getByRole("button", { name: /delete application/iu })).toBeInTheDocument();
  });

  it("renders nothing at all for a read-only role", () => {
    const { container } = renderControl({ canManage: false });
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the gate in front of it", () => {
  it("does not delete on the first click", async () => {
    const onDelete = vi.fn(async (): Promise<ActionResult> => ({ ok: true, message: "gone" }));
    const user = userEvent.setup();
    renderControl({ onDelete });

    await user.click(screen.getByRole("button", { name: /delete application/iu }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText(/delete this application permanently/iu)).toBeInTheDocument();
  });

  it("says what goes, and that it cannot be undone", async () => {
    const user = userEvent.setup();
    renderControl();
    await user.click(screen.getByRole("button", { name: /delete application/iu }));

    expect(screen.getByText(/18 answers/u)).toBeInTheDocument();
    expect(screen.getByText(/cannot be undone/iu)).toBeInTheDocument();
    // The applicant gets no notification, which the admin should know.
    expect(screen.getByText(/applicant is not told/iu)).toBeInTheDocument();
  });

  it("keeps the confirm button disabled until the email is typed", async () => {
    const user = userEvent.setup();
    renderControl();
    await user.click(screen.getByRole("button", { name: /delete application/iu }));

    const confirm = screen.getByRole("button", { name: /delete permanently/iu });
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText(/to confirm/iu), "applicant@");
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText(/to confirm/iu), "example.org");
    expect(confirm).toBeEnabled();
  });

  it("will not accept a different address", async () => {
    const user = userEvent.setup();
    renderControl();
    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    await user.type(screen.getByLabelText(/to confirm/iu), "someone.else@example.org");

    expect(screen.getByRole("button", { name: /delete permanently/iu })).toBeDisabled();
  });

  it("ignores case and surrounding spaces, which a copy-paste adds", async () => {
    const user = userEvent.setup();
    renderControl();
    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    await user.type(screen.getByLabelText(/to confirm/iu), "  Applicant@Example.ORG  ");

    expect(screen.getByRole("button", { name: /delete permanently/iu })).toBeEnabled();
  });

  it("deletes once confirmed, sending the id and the typed email", async () => {
    const onDelete = vi.fn(
      async (_formData: FormData): Promise<ActionResult> => ({ ok: true, message: "gone" }),
    );
    const user = userEvent.setup();
    renderControl({ onDelete });

    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    await user.type(screen.getByLabelText(/to confirm/iu), EMAIL);
    await user.click(screen.getByRole("button", { name: /delete permanently/iu }));

    expect(onDelete).toHaveBeenCalledOnce();
    const sent = onDelete.mock.calls[0]![0];
    expect(sent.get("responseId")).toBe("11111111-1111-1111-1111-111111111111");
    expect(sent.get("confirmEmail")).toBe(EMAIL);
  });

  it("backs out cleanly, forgetting what was typed", async () => {
    const onDelete = vi.fn(async (): Promise<ActionResult> => ({ ok: true, message: "gone" }));
    const user = userEvent.setup();
    renderControl({ onDelete });

    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    await user.type(screen.getByLabelText(/to confirm/iu), EMAIL);
    await user.click(screen.getByRole("button", { name: /^cancel$/iu }));

    expect(onDelete).not.toHaveBeenCalled();

    // Re-opening must not come back already-confirmed.
    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    expect(screen.getByLabelText(/to confirm/iu)).toHaveValue("");
    expect(screen.getByRole("button", { name: /delete permanently/iu })).toBeDisabled();
  });

  it("shows the reason when the server refuses", async () => {
    const onDelete = async (): Promise<ActionResult> => ({
      ok: false,
      error: "Your role is read-only. Ask an owner to delete an application.",
    });
    const user = userEvent.setup();
    renderControl({ onDelete });

    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    await user.type(screen.getByLabelText(/to confirm/iu), EMAIL);
    await user.click(screen.getByRole("button", { name: /delete permanently/iu }));

    expect(await screen.findByText(/role is read-only/iu)).toBeInTheDocument();
  });

  it("surfaces a thrown error rather than looking like it worked", async () => {
    const onDelete = async (): Promise<ActionResult> => {
      throw new Error("network died");
    };
    const user = userEvent.setup();
    renderControl({ onDelete });

    await user.click(screen.getByRole("button", { name: /delete application/iu }));
    await user.type(screen.getByLabelText(/to confirm/iu), EMAIL);
    await user.click(screen.getByRole("button", { name: /delete permanently/iu }));

    expect(await screen.findByText(/network died/iu)).toBeInTheDocument();
  });
});

describe("the guards behind it", () => {
  const action = readFileSync(
    join(process.cwd(), "src", "app", "admin", "responses", "actions.ts"),
    "utf8",
  );

  it("refuses a read-only role on the server too", () => {
    expect(action).toContain("if (!session.canManage)");
    expect(action).toMatch(/not signed in as an administrator/u);
  });

  it("checks the typed email against the stored one", () => {
    expect(action).toContain("confirmEmail.toLowerCase() !== response.email.toLowerCase()");
    expect(action).toMatch(/Nothing was deleted/u);
  });

  it("verifies rows were actually deleted, because RLS denies by filtering", () => {
    // A denied delete returns no error and no rows, which would otherwise read
    // as success.
    expect(action).toContain('.delete({ count: "exact" })');
    expect(action).toContain("if (!count)");
  });

  it("refreshes the pages whose numbers just changed", () => {
    for (const path of ["/admin/responses", "/admin", "/admin/analytics"]) {
      expect(action).toContain(`revalidatePath("${path}")`);
    }
  });
});

describe("the database allows it without a new policy", () => {
  const rls = readFileSync(
    join(process.cwd(), "supabase", "migrations", "20260101000200_rls.sql"),
    "utf8",
  );
  const schema = readFileSync(
    join(process.cwd(), "supabase", "migrations", "20260101000100_schema.sql"),
    "utf8",
  );

  it("already grants managers the delete", () => {
    expect(rls).toContain("create policy survey_responses_admin_delete");
    expect(rls).toContain("using (public.can_manage_surveys())");
  });

  it("takes the answers with it by cascade", () => {
    // answers has no delete policy of its own; the FK cascade does it.
    expect(schema).toContain(
      "response_id uuid not null references public.survey_responses (id) on delete cascade",
    );
  });

  it("still forbids editing a submitted answer", () => {
    // Deleting a whole application is allowed; quietly rewriting one is not.
    expect(schema).toContain("before update on public.answers");
    expect(schema).toMatch(/append-only and cannot be modified/u);
  });
});
