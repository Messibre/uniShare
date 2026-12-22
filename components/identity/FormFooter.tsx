import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The save button of an account form, with what happened last beside it. */
export function FormFooter({
  label,
  busy,
  pending,
  saved,
  error,
  variant = "ink",
}: {
  label: string;
  busy: string;
  pending: boolean;
  /** Said after a save, until the form changes again. */
  saved?: string | false;
  error?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? busy : label}
        </Button>
        {/* Always there, so the change is announced. */}
        <p role="status" className="flex items-center gap-1.5 text-body-sm text-success">
          {saved && (
            <>
              <Check className="size-4" aria-hidden="true" />
              {saved}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
