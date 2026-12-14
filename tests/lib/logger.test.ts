import { describe, it, expect } from "vitest";
import { Writable } from "node:stream";
import { buildLogger } from "@/lib/logger";
import { scrubSentryEvent } from "@/lib/sentry-scrub";

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { log: buildLogger(stream), lines };
}

describe("logger redaction", () => {
  it("never writes emails, phones, tokens or provider payloads", () => {
    const { log, lines } = capture();
    log.error(
      {
        to: "renter@example.com",
        user: { email: "a@b.com", phone: "0911223344" },
        refreshToken: "rt-secret",
        headers: { authorization: "Bearer abc", cookie: "accessToken=xyz" },
        response: { data: { email: "a@b.com" } },
        txRef: "ush_0123",
      },
      "boom",
    );
    const out = lines.join("");
    for (const secret of ["renter@example.com", "a@b.com", "0911223344", "rt-secret", "Bearer abc", "accessToken=xyz"]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain("[redacted]");
    // Ids needed to debug a payment stay.
    expect(out).toContain("ush_0123");
  });
});

describe("scrubSentryEvent()", () => {
  it("drops cookies, auth headers, request bodies and user contact details", () => {
    const event = scrubSentryEvent({
      request: {
        url: "https://app/x",
        cookies: { accessToken: "xyz" },
        headers: { authorization: "Bearer abc", cookie: "a=b", "user-agent": "UA" },
        data: { password: "hunter2" },
      },
      user: { id: "user_1", email: "a@b.com", ip_address: "1.2.3.4" },
    } as any);

    expect(event.request).toEqual({ url: "https://app/x", headers: { "user-agent": "UA" } });
    expect(event.user).toEqual({ id: "user_1" });
  });
});
