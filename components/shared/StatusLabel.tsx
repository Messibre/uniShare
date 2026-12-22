import type { Tone } from "@/lib/rentals/labels";
import { cn } from "@/lib/utils";

const TONES: Record<Tone, string> = {
  waiting: "text-warning",
  good: "text-success",
  problem: "text-error",
  closed: "text-on-surface-variant",
};

/** A state in words with a dot. The words carry the meaning; colour only helps. */
export function StatusLabel({
  label,
  tone,
  className,
}: {
  label: string;
  tone: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-label-md font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full border border-current",
          tone !== "closed" && "bg-current",
        )}
      />
      {label}
    </span>
  );
}
