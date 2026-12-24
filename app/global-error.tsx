"use client";

import { useEffect } from "react";
import { loadSentry } from "@/lib/sentry-lazy";

// This replaces the whole document, so the app's styles and fonts may be the
// part that failed. Everything it needs is written here.
const STYLES = `
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; align-content: center;
    padding: 24px; box-sizing: border-box; background: #fafaf9; color: #141413;
    font: 15px/1.55 Inter, ui-sans-serif, system-ui, sans-serif; }
  main { width: 100%; max-width: 460px; margin: 0 auto; }
  h1 { margin: 0; font-size: 26px; line-height: 1.2; letter-spacing: -0.022em; font-weight: 600; }
  p { margin: 8px 0 24px; color: #55554f; }
  button, a { display: inline-flex; align-items: center; height: 44px; padding: 0 16px;
    border-radius: 8px; font: inherit; font-weight: 600; cursor: pointer; }
  button { border: 0; background: #ff7a00; color: #111; }
  a { color: inherit; }
  :focus-visible { outline: 2px solid #ad4800; outline-offset: 2px; }
  @media (prefers-color-scheme: dark) {
    body { background: #0b0b0b; color: #f5f5f3; }
    p { color: #a9a9a3; }
    :focus-visible { outline-color: #ff7a00; }
  }
`;

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Global error:", error);
    loadSentry()
      .then((sentry) => sentry.captureException(error))
      .catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <head>
        <title>UniShare didn&apos;t load</title>
        <style>{STYLES}</style>
      </head>
      <body>
        <main>
          <h1>UniShare didn&apos;t load</h1>
          <p>
            Something broke on our side. We have been told about it. Try again, or come back in a
            few minutes.
          </p>
          <button type="button" onClick={retry}>
            Try again
          </button>{" "}
          {/* A full page load on purpose: the router may be what failed. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">Go to the home page</a>
        </main>
      </body>
    </html>
  );
}
