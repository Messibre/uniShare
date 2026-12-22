import { SUPPORT_EMAIL } from "@/lib/site";

export function SupportLink() {
  return (
    <a href={`mailto:${SUPPORT_EMAIL}`} className="break-words">
      {SUPPORT_EMAIL}
    </a>
  );
}
