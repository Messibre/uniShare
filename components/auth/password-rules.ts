import type { UseFormReturn } from "react-hook-form";

/** passwordSchema in lib/validations.ts, said before anyone gets it wrong. */
export const PASSWORD_HINT = "At least 8 characters, with a letter and a number.";

type Passwords = { password: string; confirmPassword: string };

/** The arguments for zod's refine() on a form that asks for the password twice. */
export const passwordsMatch = [
  (data: Passwords) => data.password === data.confirmPassword,
  {
    message: "The two passwords are not the same",
    path: ["confirmPassword"] as PropertyKey[],
    // Say so while other fields are still wrong too.
    when: ({ value }: { value: unknown }) => {
      const data = value as Partial<Passwords> | undefined;
      return !!data?.password && !!data.confirmPassword;
    },
  },
] as const;

/**
 * Changing the first password can break or repair the match. Only once the
 * second is typed: an error on an untouched field would come too early, and
 * its going away would move the button from under the pointer.
 */
export function recheckMatch<T extends Passwords>(
  form: Pick<UseFormReturn<T>, "getValues" | "trigger">,
) {
  const { confirmPassword } = form.getValues();
  if (confirmPassword) void form.trigger("confirmPassword" as Parameters<typeof form.trigger>[0]);
}
