import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient, ApiError } from "@/lib/api-client";
import { DetailsForm } from "@/components/identity/DetailsForm";
import { EmailForm } from "@/components/identity/EmailForm";
import { PasswordForm } from "@/components/identity/PasswordForm";

const api = vi.mocked(apiClient);
beforeEach(() => {
  api.mockReset();
});

describe("profile details", () => {
  const details = { fullName: "Jane Doe", phone: "", campusId: null };

  it("checks the phone number before sending, then says it saved", async () => {
    api.mockResolvedValue({ user: { ...details, phone: "+251911223344" } });
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(<DetailsForm user={details} />);
    const phone = screen.getByLabelText(/phone number/i);
    await user.type(phone, "123");
    await user.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText(/enter an ethiopian phone number/i)).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(api).not.toHaveBeenCalled();

    await user.clear(phone);
    await user.type(phone, "0911223344");
    await user.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("/auth/me", {
        method: "PATCH",
        body: { fullName: "Jane Doe", phone: "0911223344", campusId: null },
      }),
    );
    // The account in the store changes, and the form follows it.
    rerender(<DetailsForm user={{ ...details, phone: "+251911223344" }} />);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("keeps what was typed and says why when the save fails", async () => {
    api.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    renderWithProviders(<DetailsForm user={details} />);
    await user.type(screen.getByLabelText("Full name"), " Bekele");
    await user.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't reach unishare/i);
    expect(screen.getByLabelText("Full name")).toHaveValue("Jane Doe Bekele");
  });
});

describe("changing the email", () => {
  it("shows the new address before it changes anything", async () => {
    api.mockResolvedValue({ user: { email: "new@aau.edu.et" } });
    const user = userEvent.setup();
    renderWithProviders(<EmailForm email="old@aau.edu.et" />);
    const field = screen.getByLabelText("Email");
    await user.clear(field);
    await user.type(field, "new@aau.edu.et");
    await user.click(screen.getByRole("button", { name: "Change email" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("new@aau.edu.et");
    expect(api).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Change email" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("/auth/me", { method: "PATCH", body: { email: "new@aau.edu.et" } }),
    );
  });

  it("puts a taken address on the field", async () => {
    api.mockRejectedValue(new ApiError(409, "Email already in use"));
    const user = userEvent.setup();
    renderWithProviders(<EmailForm email="old@aau.edu.et" />);
    await user.type(screen.getByLabelText("Email"), "x");
    await user.click(screen.getByRole("button", { name: "Change email" }));
    await user.click(await screen.findByRole("button", { name: "Change email" }));
    expect(await screen.findByText("Another account uses this email")).toBeInTheDocument();
  });
});

describe("changing the password", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, next: string) {
    await user.type(screen.getByLabelText("Current password"), "old-pass-1");
    await user.type(screen.getByLabelText("New password"), next);
    await user.type(screen.getByLabelText("Repeat new password"), next);
    await user.click(screen.getByRole("button", { name: "Change password" }));
  }

  it("asks for a letter and a number, like sign-up does", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PasswordForm />);
    await fill(user, "onlyletters");
    expect(await screen.findByText(/at least one number/i)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it("puts a wrong current password on its own field", async () => {
    api.mockRejectedValue(new ApiError(401, "Current password is incorrect"));
    const user = userEvent.setup();
    renderWithProviders(<PasswordForm />);
    await fill(user, "new-pass-1");
    expect(await screen.findByText("Current password is incorrect")).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true");
  });

  it("empties the form and says it changed", async () => {
    api.mockResolvedValue({ message: "ok" });
    const user = userEvent.setup();
    renderWithProviders(<PasswordForm />);
    await fill(user, "new-pass-1");
    expect(await screen.findByText(/password changed/i)).toBeInTheDocument();
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });
});
