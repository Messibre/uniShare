import { describe, it, expect, vi, beforeEach } from "vitest";

const sendMock = vi.fn().mockResolvedValue({ id: "email_1" });

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: sendMock,
    };
  },
}));

describe("email helpers", () => {
  beforeEach(() => {
    sendMock.mockClear();
  });

  describe("in development mode", () => {
    it("logs the email instead of calling Resend", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("RESEND_API_KEY", "");

      const { sendPaymentConfirmationEmail } = await import("@/lib/email");

      const { logger } = await import("@/lib/logger");
      const logSpy = vi.spyOn(logger, "info").mockImplementation(() => {});

      await sendPaymentConfirmationEmail({
        email: "a@b.com",
        fullName: "A B",
        rentalId: "r1",
        itemName: "Bike",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-09-05"),
        amount: 200,
      });

      expect(sendMock).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalled();
      logSpy.mockRestore();
    });
  });

  describe("outside development mode", () => {
    it("calls Resend.emails.send with the confirmation email content", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const { sendPaymentConfirmationEmail } = await import("@/lib/email");

      await sendPaymentConfirmationEmail({
        email: "renter@example.com",
        fullName: "Renter Name",
        rentalId: "rental_42",
        itemName: "Tent",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-09-05"),
        amount: 1500,
      });

      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe("renter@example.com");
      expect(call.subject).toContain("Tent");
      expect(call.html).toContain("Renter Name");
      expect(call.html).toContain("1,500 ETB");
      expect(call.html).toContain("rental_42");
    });

    it("lists the rent and the refundable deposit apart when they are known", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const { sendPaymentConfirmationEmail } = await import("@/lib/email");

      await sendPaymentConfirmationEmail({
        email: "renter@example.com",
        fullName: "Renter Name",
        rentalId: "rental_42",
        itemName: "Tent",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-09-05"),
        amount: 1500,
        rent: 1200,
        deposit: 300,
      });

      const { html } = sendMock.mock.calls[0][0];
      expect(html).toContain("Rent:</strong> 1,200 ETB");
      expect(html).toContain("Refundable deposit:</strong> 300 ETB");
      expect(html).toContain("1,500 ETB");
    });

    it("tells the borrower a late payment books nothing and is owed back in full", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const { sendPaymentRefundOwedEmail } = await import("@/lib/email");

      await sendPaymentRefundOwedEmail({
        email: "renter@example.com",
        fullName: "Renter Name",
        rentalId: "rental_42",
        itemName: "Tent",
        amount: 1500,
      });

      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe("renter@example.com");
      expect(call.subject).toContain("Tent");
      expect(call.html).toContain("1,500 ETB");
      expect(call.html).toMatch(/not booked/i);
      expect(call.html).toMatch(/refund/i);
    });

    it("tells the borrower a refund was sent, with the reference, escaped", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const { sendRefundSentEmail } = await import("@/lib/email");

      await sendRefundSentEmail({
        email: "renter@example.com",
        fullName: "Renter Name",
        rentalId: "rental_42",
        itemName: "Tent",
        amount: 349.5,
        reference: "TB<55>",
      });

      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe("renter@example.com");
      expect(call.subject).toMatch(/refund sent/i);
      expect(call.html).toContain("349.50 ETB");
      expect(call.html).toContain("TB&lt;55&gt;");
      expect(call.html).not.toContain("TB<55>");
    });

    it("keeps typed names from becoming HTML in every email", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const mail = await import("@/lib/email");
      const base = {
        email: "renter@example.com",
        fullName: "<b>Renter</b>",
        rentalId: "r1",
        itemName: "<img src=x>",
        amount: 100,
      };

      await mail.sendPaymentConfirmationEmail({
        ...base,
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-09-05"),
      });
      await mail.sendPaymentRefundOwedEmail(base);
      await mail.sendRefundSentEmail({ ...base, reference: "ref" });
      await mail.sendPaymentFailedEmail({ ...base, reason: "<i>no</i>" });
      await mail.sendPasswordResetEmail({ ...base, resetLink: "https://example.com/reset" });

      expect(sendMock).toHaveBeenCalledTimes(5);
      for (const [{ html }] of sendMock.mock.calls) {
        expect(html).toContain("&lt;b&gt;Renter&lt;/b&gt;");
        expect(html).not.toMatch(/<b>Renter|<img src=x>|<i>no/);
      }
    });

    it("calls Resend.emails.send with the failure email content, including reason", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const { sendPaymentFailedEmail } = await import("@/lib/email");

      await sendPaymentFailedEmail({
        email: "renter@example.com",
        fullName: "Renter Name",
        itemName: "Tent",
        reason: "Card declined",
      });

      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.subject).toContain("Tent");
      expect(call.html).toContain("Card declined");
    });

    it("omits the reason paragraph when no reason is given", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      const { sendPaymentFailedEmail } = await import("@/lib/email");

      await sendPaymentFailedEmail({
        email: "renter@example.com",
        fullName: "Renter Name",
        itemName: "Tent",
      });

      const call = sendMock.mock.calls[0][0];
      expect(call.html).not.toContain("<strong>Reason:</strong>");
    });

    it("propagates an error thrown by Resend rather than swallowing it", async () => {
      vi.resetModules();
      vi.stubEnv("NODE_ENV", "production");
      sendMock.mockRejectedValueOnce(new Error("Resend API down"));
      const { sendPaymentFailedEmail } = await import("@/lib/email");

      await expect(
        sendPaymentFailedEmail({
          email: "renter@example.com",
          fullName: "Renter Name",
          itemName: "Tent",
        }),
      ).rejects.toThrow("Resend API down");
    });
  });
});
