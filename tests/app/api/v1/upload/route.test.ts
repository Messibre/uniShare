import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const uploadStream = vi.hoisted(() => vi.fn());
vi.mock("cloudinary", () => ({
  v2: { uploader: { upload_stream: uploadStream } },
}));
vi.mock("@/lib/rate-limit", () => ({
  uploadRateLimit: vi.fn(),
}));

import { uploadRateLimit } from "@/lib/rate-limit";
import { signAccessToken } from "@/lib/auth";
import { POST } from "@/app/api/v1/upload/route";

const mockedRateLimit = vi.mocked(uploadRateLimit);

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]);

function uploadRequest({
  file,
  field = "file",
  token = signAccessToken("user-1", "STUDENT"),
}: {
  file?: File;
  field?: string;
  token?: string | null;
} = {}) {
  const form = new FormData();
  if (file) form.append(field, file);
  return new NextRequest("http://localhost:3000/api/v1/upload", {
    method: "POST",
    body: form,
    headers: token ? { cookie: `accessToken=${token}` } : {},
  });
}

function png(bytes: Uint8Array<ArrayBuffer> = PNG_BYTES, type = "image/png") {
  return new File([bytes], "photo.png", { type });
}

let uploadedBytes: Buffer | null;

beforeEach(() => {
  process.env.CLOUDINARY_URL = "cloudinary://key:secret@demo";
  uploadedBytes = null;
  mockedRateLimit.mockResolvedValue({ success: true } as never);
  uploadStream.mockImplementation((_options, callback) => ({
    end: (buffer: Buffer) => {
      uploadedBytes = buffer;
      callback(undefined, {
        secure_url: "https://res.cloudinary.com/demo/photo.png",
        public_id: "unishare/items/photo",
      });
    },
  }));
});

describe("POST /api/v1/upload", () => {
  it("uploads a real image and returns its URL", async () => {
    const res = await POST(uploadRequest({ file: png() }));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      url: "https://res.cloudinary.com/demo/photo.png",
      publicId: "unishare/items/photo",
    });
    expect(uploadedBytes && [...uploadedBytes]).toEqual([...PNG_BYTES]);
  });

  it("rejects a request without a session", async () => {
    const res = await POST(uploadRequest({ file: png(), token: null }));
    expect(res.status).toBe(401);
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it("rejects a forged token", async () => {
    const res = await POST(uploadRequest({ file: png(), token: "not-a-jwt" }));
    expect(res.status).toBe(401);
  });

  it("limits uploads per signed-in user", async () => {
    mockedRateLimit.mockResolvedValue({ success: false } as never);

    const res = await POST(uploadRequest({ file: png() }));

    expect(res.status).toBe(429);
    expect(mockedRateLimit).toHaveBeenCalledWith("user-1");
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it("requires a file in the 'file' field", async () => {
    const res = await POST(uploadRequest({ file: png(), field: "image" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("No image file provided");
  });

  it("rejects a declared type that is not JPG, PNG or WebP", async () => {
    const res = await POST(
      uploadRequest({ file: png(PNG_BYTES, "image/gif") }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      "Only JPG, PNG or WebP images are allowed",
    );
  });

  it("rejects a file whose bytes are not an image, whatever its type says", async () => {
    const res = await POST(
      uploadRequest({ file: png(new TextEncoder().encode("<script>")) }),
    );
    expect(res.status).toBe(400);
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it("rejects an image over 5MB", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PNG_BYTES);

    const res = await POST(uploadRequest({ file: png(big) }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Image must be 5MB or smaller");
    expect(uploadStream).not.toHaveBeenCalled();
  });

  it("reports a storage failure as a bad gateway", async () => {
    uploadStream.mockImplementation((_options, callback) => ({
      end: () => callback(new Error("cloudinary down")),
    }));

    const res = await POST(uploadRequest({ file: png() }));
    expect(res.status).toBe(502);
  });
});
