import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders, resetAuthStore } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ApiError, apiClient } from "@/lib/api-client";

const router = { replace: vi.fn(), push: vi.fn() };
let query = "";
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiClient: vi.fn(),
}));

import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { LoginForm } from "@/components/auth/LoginForm";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

const api = vi.mocked(apiClient);
const user = { id: "u1", fullName: "Hanna T", email: "h@example.com", role: "STUDENT" as const, isIdVerified: false };

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { selector: "input" }), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const link = (name: string) => screen.getByRole("link", { name });

beforeEach(() => {
  query = "";
  api.mockReset();
  router.replace.mockClear();
  router.push.mockClear();
  resetAuthStore();
});

describe("sign in", () => {
  it("says why, and keeps the destination on the way to a new account or a reset", () => {
    query = "redirect=%2Fitems%2Fcreate";
    renderWithProviders(<LoginForm />);
    expect(screen.getByText("You need to sign in to list an item.")).toBeInTheDocument();
    expect(link("Create an account")).toHaveAttribute("href", "/register?redirect=%2Fitems%2Fcreate");
    expect(link("Forgot your password?")).toHaveAttribute(
      "href",
      "/forgot-password?redirect=%2Fitems%2Fcreate",
    );
  });

  it("ignores a destination on another site", async () => {
    query = "redirect=https%3A%2F%2Fevil.com";
    api.mockResolvedValue({ user });
    renderWithProviders(<LoginForm />);
    expect(screen.queryByText(/You need to sign in/)).toBeNull();
    expect(link("Create an account")).toHaveAttribute("href", "/register");
    type("Email", "h@example.com");
    type("Password", "Password123");
    press("Sign in");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard"));
  });

  it("announces a wrong password and lets the person try again", async () => {
    api.mockRejectedValue(new ApiError(401, "Invalid email or password"));
    renderWithProviders(<LoginForm />);
    type("Email", "h@example.com");
    type("Password", "wrong");
    press("Sign in");
    expect(await screen.findByRole("alert")).toHaveTextContent("The email or the password is wrong");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("stays on the form, busy, until the next page is there", async () => {
    query = "redirect=%2Fprofile";
    api.mockResolvedValue({ user });
    renderWithProviders(<LoginForm />);
    type("Email", "h@example.com");
    type("Password", "Password123");
    press("Sign in");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/profile"));
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
  });

  it("ties an error to its field", async () => {
    renderWithProviders(<LoginForm />);
    press("Sign in");
    const email = screen.getByLabelText("Email");
    await waitFor(() => expect(email).toBeInvalid());
    expect(email).toHaveAccessibleDescription(/Enter your email/);
    expect(api).not.toHaveBeenCalled();
  });
});

describe("create account", () => {
  const fill = (password = "Password123", again = password) => {
    type("Full name", "Hanna T");
    type("Email", "h@example.com");
    type(/^Phone/, "0911 223 344");
    type("Password", password);
    type("Repeat password", again);
  };

  it("says what an account needs and what it agrees to", () => {
    renderWithProviders(<RegisterForm />);
    expect(screen.getByText(/your account must be verified/)).toBeInTheDocument();
    expect(link("Terms")).toHaveAttribute("href", "/terms");
    expect(link("Privacy policy")).toHaveAttribute("href", "/privacy");
  });

  it("sends the person on to where they were going", async () => {
    query = "redirect=%2Fitems%2Fi1";
    api.mockResolvedValue({ user });
    renderWithProviders(<RegisterForm />);
    expect(screen.getByText("You need an account to ask for this item.")).toBeInTheDocument();
    expect(link("Sign in")).toHaveAttribute("href", "/login?redirect=%2Fitems%2Fi1");
    fill();
    press("Create account");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/items/i1"));
    expect(api.mock.calls[0][1]?.body).toMatchObject({
      fullName: "Hanna T",
      email: "h@example.com",
      phone: "0911 223 344",
      password: "Password123",
    });
    expect(api.mock.calls[0][1]?.body).not.toHaveProperty("confirmPassword");
  });

  it.each([
    ["Password", "Password must contain at least one number"],
    ["Pass1", "Password must be at least 8 characters"],
  ])("checks the server's password rules before sending %s", async (password, message) => {
    renderWithProviders(<RegisterForm />);
    fill(password);
    press("Create account");
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it("says the passwords differ even while another field is wrong", async () => {
    renderWithProviders(<RegisterForm />);
    fill("Password123", "Password124");
    type("Email", "nope");
    press("Create account");
    expect(await screen.findByText("The two passwords are not the same")).toBeInTheDocument();
    expect(screen.getByText(/Enter your email/)).toBeInTheDocument();
  });

  it("points someone who already has an account to sign in or reset", async () => {
    api.mockRejectedValue(new ApiError(409, "Email already registered"));
    renderWithProviders(<RegisterForm />);
    fill();
    press("Create account");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This email already has an account.");
    expect(alert.querySelector('a[href="/forgot-password"]')).not.toBeNull();
  });

  it("puts the server's field errors on the fields", async () => {
    api.mockRejectedValue(
      new ApiError(400, "Validation failed", {
        details: { fieldErrors: { email: ["Invalid email address"] } },
      }),
    );
    renderWithProviders(<RegisterForm />);
    fill();
    press("Create account");
    await waitFor(() =>
      expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Invalid email address"),
    );
    expect(screen.queryByText("Validation failed")).toBeNull();
  });
});

describe("forgot password", () => {
  it("says how long the link lasts, mentions spam, and sends again", async () => {
    api.mockResolvedValue({ message: "ok" });
    renderWithProviders(<ForgotPasswordForm />);
    type("Email", "h@example.com");
    press("Send the link");
    expect(await screen.findByRole("heading", { name: "Check your email" })).toHaveFocus();
    expect(screen.getByText("h@example.com")).toBeInTheDocument();
    expect(screen.getByText(/1 hour/)).toBeInTheDocument();
    expect(screen.getByText(/spam/)).toBeInTheDocument();

    press("Send it again");
    expect(await screen.findByRole("status")).toHaveTextContent("We sent it again");
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[1][1]?.body).toMatchObject({ email: "h@example.com" });
  });

  it("does not claim an email was sent when the request failed", async () => {
    api.mockRejectedValue(new ApiError(500, "Internal server error"));
    renderWithProviders(<ForgotPasswordForm />);
    type("Email", "h@example.com");
    press("Send the link");
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side");
    expect(screen.queryByText("Check your email")).toBeNull();
  });
});

describe("reset password", () => {
  const submit = () => {
    type("New password", "Password123");
    type("New password again", "Password123");
    press("Save new password");
  };

  it("offers a new link when this one is used up", async () => {
    api.mockRejectedValue(new ApiError(400, "Invalid or expired token", { error: "x" }));
    renderWithProviders(<ResetPasswordForm token="t" />);
    submit();
    await screen.findByRole("heading", { name: "This link no longer works" });
    expect(screen.getByText("Ask for a new link").closest("a")).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("works for a signed-in person, and ends that session so they can sign in anew", async () => {
    useAuthStore.setState({ user, isAuthenticated: true, isLoading: false });
    api.mockResolvedValue({ message: "ok" });
    renderWithProviders(<ResetPasswordForm token="t" />);
    submit();
    await screen.findByRole("heading", { name: "Your password is changed" });
    expect(screen.getByText("Sign in").closest("a")).toHaveAttribute("href", "/login");
    expect(api.mock.calls.map(([path]) => path)).toEqual(["/auth/reset-password", "/auth/logout"]);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
