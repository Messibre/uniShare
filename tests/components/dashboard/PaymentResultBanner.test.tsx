import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const replace = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/rentals/r1",
  useSearchParams: () => new URLSearchParams(search),
}));

import { PaymentResultBanner } from "@/components/dashboard/PaymentResultBanner";

describe("PaymentResultBanner", () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it("announces a successful payment", () => {
    search = "payment=success";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/payment received/i);
  });

  it("announces a failed payment and says it can be retried", () => {
    search = "payment=failed";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/did not go through/i);
  });

  it("tells the renter a refund is coming when the booking was no longer available", () => {
    search = "payment=refund";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/refund/i);
  });

  it("explains a payment that is still being confirmed", () => {
    search = "payment=pending";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/still confirming/i);
  });

  it("removes the payment param from the URL and keeps the others", () => {
    search = "payment=success&tab=owner";
    render(<PaymentResultBanner />);
    expect(replace).toHaveBeenCalledWith("/rentals/r1?tab=owner", {
      scroll: false,
    });
  });

  it("renders nothing and leaves the URL alone without a payment param", () => {
    search = "tab=owner";
    const { container } = render(<PaymentResultBanner />);
    expect(container).toBeEmptyDOMElement();
    expect(replace).not.toHaveBeenCalled();
  });

  it("renders nothing for an unknown payment value", () => {
    search = "payment=hacked";
    const { container } = render(<PaymentResultBanner />);
    expect(container).toBeEmptyDOMElement();
  });
});
