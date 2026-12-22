import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "Rent campus gear",
  description:
    "Rent cameras, calculators, furniture, and event kit at campuses in Addis Ababa. Browse without an account.",
};

// Signed-in visitors never get here: proxy.ts sends them to their dashboard.
export default function RootPage() {
  return <LandingPage />;
}
