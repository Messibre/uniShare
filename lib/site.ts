// The one contact address the public pages show (about, terms, privacy).
// The site owner sets it to a mailbox they read.
export const SUPPORT_EMAIL = "support@unishare.com";

/** The site's own address, without a slash at the end. */
export const SITE_URL = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
