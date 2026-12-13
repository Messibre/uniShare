import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/validations";
import { comparePassword } from "@/lib/bcrypt";
import prisma from "@/lib/prisma";
import { setAuthCookies } from "@/lib/auth";
import { startSession } from "@/lib/refresh-tokens";
import { logger } from "@/lib/logger";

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

    const user = await prisma.endUser.findUnique({
      where: { email },
    });

    if (!user || user.deletedAt) {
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
