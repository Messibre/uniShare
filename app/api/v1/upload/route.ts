import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { verifyAccessToken } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { uploadRateLimit } from "@/lib/rate-limit";
import { detectImageType } from "@/lib/utils/image-type";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
// Room for the multipart boundaries and headers around the file.
const MAX_BODY_SIZE = MAX_FILE_SIZE + 64 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const INVALID_TYPE = "Only JPG, PNG or WebP images are allowed";
const TOO_LARGE = "Image must be 5MB or smaller";

function uploadToCloudinary(buffer: Buffer) {
  return new Promise<{ secure_url: string; public_id: string }>(
    (resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: "unishare/items",
          resource_type: "image",
          transformation: [{ width: 1600, height: 1600, crop: "limit" }],
        },
        (error, result) => {
          if (error || !result) reject(error ?? new Error("Upload failed"));
          else resolve(result);
        },
      );
      stream.end(buffer);
    },
  );
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const token = req.cookies.get("accessToken")?.value;
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let userId: string;
  try {
    userId = verifyAccessToken(token).userId;
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { success } = await uploadRateLimit(userId);
  if (!success) {
    return NextResponse.json(
      { error: "Too many uploads. Try again in an hour." },
      { status: 429 },
    );
  }

  // Refuse an oversized body before formData() buffers it.
  if (Number(req.headers.get("content-length")) > MAX_BODY_SIZE) {
    return badRequest(TOO_LARGE);
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get("file");
  } catch (error) {
    logger.error({ err: error }, "POST /api/v1/upload form parse error");
    return badRequest("Could not read the uploaded file");
  }

  if (!(file instanceof File)) {
    return badRequest("No image file provided");
  }
  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    return badRequest(INVALID_TYPE);
  }
  if (file.size > MAX_FILE_SIZE) {
    return badRequest(TOO_LARGE);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // The MIME type above is the client's claim. Check what the bytes are.
  if (!detectImageType(buffer)) {
    return badRequest(INVALID_TYPE);
  }

  if (!process.env.CLOUDINARY_URL) {
    logger.error({}, "CLOUDINARY_URL is not configured");
    return NextResponse.json(
      { error: "Image storage is not configured" },
      { status: 500 },
    );
  }

  try {
    const result = await uploadToCloudinary(buffer);
    return NextResponse.json(
      { url: result.secure_url, publicId: result.public_id },
      { status: 201 },
    );
  } catch (error) {
    logger.error({ err: error }, "POST /api/v1/upload cloudinary error");
    return NextResponse.json(
      { error: "Failed to upload image" },
      { status: 502 },
    );
  }
}
