import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";
import { addDays, todayKey } from "@/lib/utils/calendar";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "r1" }),
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import RentalDetailPage from "@/app/(dashboard)/rentals/[id]/page";

const HOUR = 3600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const day = (offsetDays: number) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() + offsetDays * 24 * HOUR).toISOString();
};

const base = {
  id: "r1",
  itemId: "i1",
  renterId: "renter_1",
  ownerId: "owner_1",
  startDate: day(0),
  endDate: day(2),
  totalPrice: 450,
  status: "CONFIRMED",
  createdAt: ago(48 * HOUR),
  updatedAt: ago(HOUR),
  item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50 },
  renter: { id: "renter_1", fullName: "Jane Doe", email: "jane@aau.edu.et", phone: "0911000001" },
  owner: { id: "owner_1", fullName: "Abel Tesfaye", email: "abel@aau.edu.et", phone: "0911000002" },
  statusLogs: [],
  payments: [],
  disputes: [],
};

function serve(overrides: Record<string, unknown>) {
  const rental = { ...base, ...overrides };
  mockedApiClient.mockReset();
  mockedApiClient.mockResolvedValue({ rental });
}

function signIn(id: string) {
  useAuthStore.setState({
    user: { id, fullName: "Someone", email: "s@aau.edu.et", role: "STUDENT", isIdVerified: true },
    isAuthenticated: true,
    isLoading: false,
  });
}

const reportsSent = () =>
  mockedApiClient.mock.calls.filter(([path]) => path === "/rentals/r1/reports").map(([, o]) => (o as any).body);

describe("rental page after payment", () => {
  beforeEach(() => signIn("renter_1"));

  it("shows the other side's phone once paid, and says when it will show", async () => {
    serve({});
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText(/0911000002/)).toBeInTheDocument();

    serve({ status: "AWAITING_PAYMENT", holdExpiresAt: new Date(Date.now() + HOUR).toISOString(), owner: { ...base.owner, phone: null } });
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText(/phone number shows once the rental is paid/i)).toBeInTheDocument();
  });

  it("lets either side report a no-show with new dates from the start day", async () => {
    signIn("owner_1");
    serve({});
    const user = userEvent.setup();
    renderWithProviders(<RentalDetailPage />);
    await user.click(await screen.findByRole("button", { name: /report a no-show/i }));
    // The calendar opens on tomorrow's month: pick a day in the next one.
    const next = new Date(`${addDays(todayKey(), 1).slice(0, 7)}-15T00:00:00.000Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const name = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    await user.click(await screen.findByRole("button", { name: "Next month" }));
    await user.click(await screen.findByRole("button", { name: new RegExp(name.format(next)) }));
    await user.click(screen.getByRole("button", { name: /move the days/i }));
    await waitFor(() =>
      expect(reportsSent()).toEqual([
        { type: "NO_SHOW", newStartDate: next.toISOString(), note: undefined },
      ]),
    );
  });

  it("sends a second no-show to an admin", async () => {
    serve({ rescheduledAt: ago(24 * HOUR) });
    const user = userEvent.setup();
    renderWithProviders(<RentalDetailPage />);
    await user.click(await screen.findByRole("button", { name: /report a no-show/i }));
    await user.click(screen.getByRole("button", { name: /send to an admin/i }));
    await waitFor(() => expect(reportsSent()).toEqual([{ type: "NO_SHOW", note: undefined }]));
  });

  it("lets the renter object to the handover within 24 hours", async () => {
    serve({ status: "ACTIVE", handoverAt: ago(2 * HOUR) });
    const user = userEvent.setup();
    renderWithProviders(<RentalDetailPage />);
    await user.click(await screen.findByRole("button", { name: /object to the handover/i }));
    await user.type(screen.getByLabelText(/what went wrong/i), "Wrong camera");
    await user.click(screen.getByRole("button", { name: /send objection/i }));
    await waitFor(() =>
      expect(reportsSent()).toEqual([{ type: "HANDOVER_OBJECTION", note: "Wrong camera" }]),
    );
  });

  it("offers no objection after 24 hours", async () => {
    serve({ status: "ACTIVE", handoverAt: ago(25 * HOUR) });
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByRole("button", { name: /record the return/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /object to the handover/i })).not.toBeInTheDocument();
  });

  it("asks each side for the returned item's condition", async () => {
    serve({ status: "RETURN_PENDING", handoverAt: ago(48 * HOUR), returnedAt: ago(HOUR) });
    const user = userEvent.setup();
    renderWithProviders(<RentalDetailPage />);
    await user.click(await screen.findByLabelText(/there is a problem/i));
    await user.type(screen.getByLabelText(/what is wrong/i), "Lens scratched");
    await user.click(screen.getByRole("button", { name: /send your answer/i }));
    await waitFor(() =>
      expect(reportsSent()).toEqual([
        { type: "CONDITION", verdict: "PROBLEM", note: "Lens scratched", photoUrl: undefined },
      ]),
    );
  });

  it("lets the owner report an overdue item as not returned", async () => {
    signIn("owner_1");
    serve({ status: "OVERDUE", handoverAt: ago(96 * HOUR) });
    const user = userEvent.setup();
    renderWithProviders(<RentalDetailPage />);
    await user.click(await screen.findByRole("button", { name: /report it missing/i }));
    await user.type(screen.getByLabelText(/what happened/i), "No reply for days");
    await user.click(screen.getByRole("button", { name: /send to an admin/i }));
    await waitFor(() =>
      expect(reportsSent()).toEqual([{ type: "MISSING_ITEM", note: "No reply for days" }]),
    );
  });

  it("shows the decided deposit outcome and the admin's reason", async () => {
    serve({
      status: "RETURN_PENDING",
      returnedAt: ago(48 * HOUR),
      depositOutcome: "PARTIAL_REFUND",
      depositToLender: 20,
      disputes: [
        {
          id: "d1",
          kind: "RETURN_CONDITION",
          status: "RESOLVED",
          notes: "Strap torn",
          resolution: "PARTIAL_REFUND",
          depositToLender: 20,
          reason: "Photos show the tear",
          createdAt: ago(40 * HOUR),
          resolvedAt: ago(HOUR),
        },
      ],
    });
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText(/20 ETB of the deposit goes to Abel/i)).toBeInTheDocument();
    expect(screen.getByText(/photos show the tear/i)).toBeInTheDocument();
  });
});
