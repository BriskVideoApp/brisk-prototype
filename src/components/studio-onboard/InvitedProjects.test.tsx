// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { TestSdkClient } from "@/backend/test-session";
import { InvitedProjects } from "./InvitedProjects";

afterEach(cleanup);

it("shows a verified recipient their invitation before displaying the shared Brief", async () => {
  let accepted = false;
  let revoked = false;
  const rpc = vi.fn((name: string, params: Record<string, unknown>) => ({
    retry: () => ({ abortSignal: async () => {
      const item = { id: "invitation", name: "ChopChop launch", role: "client_user" };
      if (name === "accept_work_invitation") {
        expect(params).toEqual({ p_invitation: "invitation" });
        accepted = true;
        return { data: null };
      }
      expect(name).toBe("read_invited_work");
      return { data: { invitations: accepted ? [] : [item], projects: accepted && !revoked
        ? [{ ...item, id: "project", brief: { description: "A film about the Studio" } }] : [] } };
    } }),
  }));
  const client = { schema: () => ({ rpc }) } as unknown as TestSdkClient;
  render(<InvitedProjects client={client} onSignOut={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
  await screen.findByText("A film about the Studio");
  expect(screen.queryByRole("button", { name: "Invite teammate" })).toBeNull();
  revoked = true;
  fireEvent.focus(window);
  await waitFor(() => expect(screen.queryByText("A film about the Studio")).toBeNull());
  expect(screen.getByText("You have no project invitations or assignments.")).toBeTruthy();
});
