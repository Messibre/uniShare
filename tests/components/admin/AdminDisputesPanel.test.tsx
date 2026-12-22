import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

import { apiClient } from "@/lib/api-client";
import AdminLayout from "@/app/(dashboard)/admin/layout";
import AdminDisputesPage from "@/app/(dashboard)/admin/disputes/page";

const dispute = {
  id: "d1",
  kind: "RETURN_CONDITION",
  status: "OPEN",
  openedById: "u2",
  notes: "Strap torn",
  resolution: null,
  depositToLender: null,
  reason: null,
  resolvedAt: null,
  createdAt: "2026-12-22T10:00:00.000Z",
  rental: {
    id: "r1",
    status: "DISPUTED",
    renterId: "u1",
    ownerId: "u2",
    startDate: "2026-12-20T00:00:00.000Z",
    endDate: "2026-12-22T00:00:00.000Z",
    handoverAt: "2026-12-20T09:00:00.000Z",
    returnedAt: "2026-12-22T09:00:00.000Z",
    renterCondition: "OK",
    renterConditionNote: null,
    renterConditionPhotoUrl: null,
    ownerCondition: "PROBLEM",
    ownerConditionNote: "Strap torn",
    ownerConditionPhotoUrl: "https://res.cloudinary.com/demo/image/upload/v1/strap.jpg",
    item: { id: "i1", name: "Camera", ownerType: "USER" },
    renter: { id: "u1", fullName: "Rahel", email: "r@aau.edu.et", phone: "0911" },
    owner: { id: "u2", fullName: "Dawit", email: "d@aau.edu.et", phone: "0922" },
    deposit: 500,
  },
};

let decided: object[] = [];
let open: object[] = [];

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/disputes");
  decided = [];
  open = [dispute];
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockImplementation(async (path: string, options?: any) => {
    if (path === "/admin/disputes") {
      return { disputes: options?.params?.status === "OPEN" ? open : decided };
    }
    if (path === "/admin") return { stats: {}, readOnly: false };
    return { message: "Dispute resolved" };
  });
  useAuthStore.setState({
    user: { id: "a1", fullName: "Admin", email: "a@unishare.test", role: "ADMIN", isIdVerified: true },
    isAuthenticated: true,
    isLoading: false,
  });
});

describe("admin disputes page", () => {
  it("shows what an admin needs to decide", async () => {
    renderWithProviders(<AdminDisputesPage />);
    expect(await screen.findByText("Strap torn")).toBeInTheDocument();
    expect(screen.getByText(/opened by the owner, dawit/i)).toBeInTheDocument();
    expect(screen.getByText("Says the return was fine")).toBeInTheDocument();
    expect(screen.getByText("Reports a problem")).toBeInTheDocument();
    expect(screen.getByText("Deposit paid").nextSibling).toHaveTextContent("500 ETB");
    expect(screen.getByRole("link", { name: /photo from dawit/i })).toHaveAttribute(
      "href",
      dispute.rental.ownerConditionPhotoUrl,
    );
  });

  it("picks nothing for the admin, and says what is missing", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminDisputesPage />);
    const radios = await screen.findAllByRole("radio");
    radios.forEach((radio) => expect(radio).not.toBeChecked());
    await waitFor(() => expect(radios[0]).toBeEnabled());

    await user.click(screen.getByRole("button", { name: "Review decision" }));
    expect(screen.getByText("Choose a decision.")).toBeInTheDocument();
    expect(screen.getByText("Give a reason.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("sends a partial decision with the amount and the reason, after a last look", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminDisputesPage />);
    const split = await screen.findByRole("radio", { name: /split the deposit/i });
    await waitFor(() => expect(split).toBeEnabled());
    await user.click(split);
    await user.type(screen.getByLabelText("To Dawit, in ETB"), "120.50");
    expect(screen.getByText("Rahel gets the other 379.50 ETB.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "The strap was fine at handover");
    await user.click(screen.getByRole("button", { name: "Review decision" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("To Rahel").nextSibling).toHaveTextContent("379.50 ETB");
    expect(within(dialog).getByText("To Dawit").nextSibling).toHaveTextContent("120.50 ETB");
    expect(apiClient).not.toHaveBeenCalledWith("/admin/disputes/d1", expect.anything());

    await user.click(within(dialog).getByRole("button", { name: "Decide" }));
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/admin/disputes/d1", {
        method: "PATCH",
        body: {
          resolution: "PARTIAL_REFUND",
          depositToLender: "120.50",
          reason: "The strap was fine at handover",
        },
      }),
    );
  });

  it("refuses to split off the whole deposit", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminDisputesPage />);
    const split = await screen.findByRole("radio", { name: /split the deposit/i });
    await waitFor(() => expect(split).toBeEnabled());
    await user.click(split);
    await user.type(screen.getByLabelText("To Dawit, in ETB"), "500");
    await user.type(screen.getByLabelText("Reason"), "x");
    await user.click(screen.getByRole("button", { name: "Review decision" }));
    expect(screen.getByText("Use an amount between 0 and 500 ETB.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("leaves the decision to another admin when this one is a party", async () => {
    open = [{ ...dispute, rental: { ...dispute.rental, ownerId: "a1" } }];
    renderWithProviders(<AdminDisputesPage />);
    expect(await screen.findByText("Another admin must decide")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("lets an admin decide about a platform item they stand in for", async () => {
    open = [
      {
        ...dispute,
        rental: {
          ...dispute.rental,
          ownerId: "a1",
          item: { ...dispute.rental.item, ownerType: "PLATFORM" },
        },
      },
    ];
    renderWithProviders(<AdminDisputesPage />);
    expect(
      await screen.findByRole("radio", { name: "All of the deposit to UniShare" }),
    ).toBeInTheDocument();
  });

  // 500 - 166.67 is 333.33000000000004 in plain numbers.
  it("splits a deposit to the santim", async () => {
    decided = [
      { ...dispute, status: "RESOLVED", resolution: "PARTIAL_REFUND", depositToLender: 166.67 },
    ];
    const user = userEvent.setup();
    renderWithProviders(<AdminDisputesPage />);
    const split = await screen.findByRole("radio", { name: /split the deposit/i });
    await waitFor(() => expect(split).toBeEnabled());
    await user.click(split);
    await user.type(screen.getByLabelText("To Dawit, in ETB"), "166.67");
    expect(screen.getByText("Rahel gets the other 333.33 ETB.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "Shared");
    await user.click(screen.getByRole("button", { name: "Review decision" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("To Rahel").nextSibling).toHaveTextContent("333.33 ETB");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("tab", { name: "Decided" }));
    expect(await screen.findByText(/split: 333\.33 ETB to Rahel/)).toBeInTheDocument();
  });

  it("shows who decided what, and why", async () => {
    decided = [
      {
        ...dispute,
        status: "RESOLVED",
        resolution: "PARTIAL_REFUND",
        depositToLender: 120.5,
        reason: "Both share it",
        resolvedAt: "2026-12-23T10:00:00.000Z",
        resolvedBy: "Hanna",
      },
    ];
    const user = userEvent.setup();
    renderWithProviders(<AdminDisputesPage />);
    await user.click(screen.getByRole("tab", { name: "Decided" }));
    expect(
      await screen.findByText("The deposit was split: 379.50 ETB to Rahel, 120.50 ETB to Dawit."),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Hanna, /)).toBeInTheDocument();
    expect(window.location.search).toBe("?show=decided");
  });

  it("never shows a failed load as no disputes", async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error("down"));
    renderWithProviders(<AdminDisputesPage />);
    expect(await screen.findByText("The disputes didn't load")).toBeInTheDocument();
    expect(screen.queryByText("No disputes to decide")).not.toBeInTheDocument();
  });

  it("is for admins only", async () => {
    const student = { id: "u1", fullName: "Student", email: "s@aau.edu.et", role: "STUDENT", isIdVerified: true } as const;
    useAuthStore.setState({ user: student });
    vi.mocked(apiClient).mockImplementation(async (path: string) =>
      path === "/auth/me" ? { user: student } : {},
    );
    renderWithProviders(
      <AdminLayout>
        <AdminDisputesPage />
      </AdminLayout>,
    );
    expect(await screen.findByText("This page is for admins")).toBeInTheDocument();
    expect(apiClient).not.toHaveBeenCalledWith("/admin/disputes", expect.anything());
  });
});
