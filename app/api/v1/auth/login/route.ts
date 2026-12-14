import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/validations";
import { comparePassword } from "@/lib/bcrypt";
import prisma from "@/lib/prisma";
import { setAuthCookies } from "@/lib/auth";
import { startSession } from "@/lib/refresh-tokens";
import { logger } from "@/lib/logger";
import { loginEmailRateLimit } from "@/lib/rate-limit";

// A real bcrypt hash (cost 10, random password nobody knows). Comparing
// against it for unknown emails makes a miss take as long as a wrong password.
const TIMING_DUMMY_HASH =
  "$2b$10$ifpeTRLtVm/xLfLhHewJmewkN3n.jgqPoOizooJm4J5eVKvOkGINi";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { email, password } = parsed.data;

    const { success } = await loginEmailRateLimit(email.toLowerCase());
    if (!success) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again in 15 minutes." },
        { status: 429 },
      );
    }

    const user = await prisma.endUser.findUnique({
      where: { email },
    });

    if (!user || user.deletedAt) {
      await comparePassword(password, TIMING_DUMMY_HASH);
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 },
      );
    }

    const isPasswordValid = await comparePassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 },
      );
    }

    const { accessToken, refreshToken } = await startSession(user);

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          isIdVerified: user.isIdVerified,
        },
      },
      { status: 200 },
    );

    return setAuthCookies(response, accessToken, refreshToken);
  } catch (error) {
    logger.error({ err: error }, "Login error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
