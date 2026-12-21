import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";

const replace = vi.fn();
let search = "";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/profile",
  useSearchParams: () => new URLSearchParams(search),
}));

import { apiClient } from "@/lib/api-client";
import { FaydaVerification } from "@/components/identity/FaydaVerification";

function serveStatus(status: Record<string, unknown>) {
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/identity/status") return status;
    throw new Error(`unexpected ${path}`);
  });
}

const unverified = { enabled: true, verified: false, method: "NONE", label: "Not verified" };

describe("FaydaVerification", () => {
  beforeEach(() => {
    search = "";
    replace.mockClear();
  });

  it("offers Fayda to an unverified user when the flag is on", async () => {
    serveStatus(unverified);
    renderWithProviders(<FaydaVerification />);

    expect(await screen.findByText("Not verified")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /verify with fayda/i })).toHaveAttribute(
      "href",
      "/api/v1/identity/fayda/start",
    );
  });

  it("shows the sandbox label and no button once verified with Fayda", async () => {
    serveStatus({ enabled: true, verified: true, method: "FAYDA", label: "Verified (Fayda sandbox)" });
    renderWithProviders(<FaydaVerification />);

    expect(await screen.findByText("Verified (Fayda sandbox)")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /verify with fayda/i })).not.toBeInTheDocument();
  });

  it("shows an admin verification as such", async () => {
    serveStatus({ enabled: true, verified: true, method: "ADMIN_MANUAL", label: "Verified by admin" });
    renderWithProviders(<FaydaVerification />);

    expect(await screen.findByText("Verified by admin")).toBeInTheDocument();
  });

  it("says an admin removed the verification and offers no Fayda button (FAY-15)", async () => {
    serveStatus({ ...unverified, revoked: true, label: "Verification removed by an admin" });
    renderWithProviders(<FaydaVerification />);

    expect(await screen.findByText("Verification removed by an admin")).toBeInTheDocument();
    expect(screen.getByText(/contact support/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /verify with fayda/i })).not.toBeInTheDocument();
  });

  it("has no button while the flag is off and says an admin verifies instead", async () => {
    serveStatus({ ...unverified, enabled: false });
    renderWithProviders(<FaydaVerification />);

    expect(await screen.findByText(/an admin/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /verify with fayda/i })).not.toBeInTheDocument();
  });

  it.each([
    ["success", /verified with fayda/i],
    ["failed", /did not complete/i],
    ["cancelled", /cancelled/i],
    ["duplicate", /another UniShare account/i],
    ["revoked", "Your verification was removed by an admin. Contact support."],
  ])("announces the %s result from the callback and clears it from the URL", async (outcome, text) => {
    search = `fayda=${outcome}`;
    serveStatus(unverified);
    renderWithProviders(<FaydaVerification />);

    expect(await screen.findByRole("status")).toHaveTextContent(text);
    expect(replace).toHaveBeenCalledWith("/profile", { scroll: false });
  });

  it("ignores an unknown result", async () => {
    search = "fayda=<script>";
    serveStatus(unverified);
    renderWithProviders(<FaydaVerification />);

    await screen.findByText("Not verified");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
