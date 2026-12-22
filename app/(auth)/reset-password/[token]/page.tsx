import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSkeleton } from "@/components/auth/AuthPage";
import { DeadLink, ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { logger } from "@/lib/logger";
import prisma from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Set a new password",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ token: string }> };

export default function ResetPasswordPage({ params }: Props) {
  return (
    <Suspense fallback={<AuthSkeleton title="Set a new password" fields={2} />}>
      <ResetPassword params={params} />
    </Suspense>
  );
}

async function ResetPassword({ params }: Props) {
  const { token } = await params;
  return (await isDead(token)) ? <DeadLink /> : <ResetPasswordForm token={token} />;
}

/**
 * Says so before someone types a new password twice. The API still decides:
 * if this check cannot run, the form shows and the API answers.
 */
async function isDead(token: string) {
  try {
    const link = await prisma.passwordResetToken.findUnique({
      where: { token },
      select: { used: true, expiresAt: true },
    });
    return !link || link.used || link.expiresAt < new Date();
  } catch (error) {
    logger.error({ err: error }, "Reset link check failed");
    return false;
  }
}
