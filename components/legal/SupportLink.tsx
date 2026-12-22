import { SUPPORT_EMAIL } from "@/lib/site";

export function SupportLink() {
  return (
    <a href={`mailto:${SUPPORT_EMAIL}`} className="break-words underline underline-offset-3">
      {SUPPORT_EMAIL}
    </a>
  );
}
