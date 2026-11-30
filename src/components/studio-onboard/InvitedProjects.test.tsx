// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

it("loads and refreshes chat for an open project without disturbing the draft", async () => {
  const project = { id: "project", name: "Fixture film", role: "client_user", brief: {} };
  const first = { id: "one", body: "Studio opened the conversation", author: "Studio", createdAt: "2026-11-29T09:00:00Z" };
  const second = { ...first, id: "two", body: "Studio followed up" };
  let messages = [first];
  const rpc = vi.fn((name: string) => ({
    retry: () => ({ abortSignal: async () => {
      if (name === "read_invited_work") return { data: { invitations: [], projects: [project] } };
      expect(name).toBe("read_client_project_chat");
      return { data: messages };
    } }),
  }));
  const client = { schema: () => ({ rpc }) } as unknown as TestSdkClient;
  render(<InvitedProjects client={client} onSignOut={() => {}} />);
  const summary = await screen.findByText("Fixture film");
  const details = summary.closest("details")!;
  expect(rpc.mock.calls.map(([name]) => name)).not.toContain("read_client_project_chat");
  vi.useFakeTimers();
  try {
    await act(async () => {
      details.open = true;
      fireEvent(details, new Event("toggle"));
    });
    expect(screen.getByText(first.body)).toBeTruthy();

    const composer = screen.getByLabelText("Message to Studio") as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "My unfinished reply" } });
    messages = [first, second];
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(screen.getByText(second.body)).toBeTruthy();
    expect(composer.value).toBe("My unfinished reply");

    await act(async () => {
      details.open = false;
      fireEvent(details, new Event("toggle"));
    });
    rpc.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain("read_client_project_chat");
  } finally {
    vi.useRealTimers();
  }
});
