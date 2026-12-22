"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface ImageUploadProps {
  value?: string;
  onChange: (url: string) => void;
  /** A form that saved during an upload would lose the photo. */
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}

export function ImageUpload({ value, onChange, onUploadingChange, disabled }: ImageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setUploading] = useState(false);
  const setIsUploading = (uploading: boolean) => {
    setUploading(uploading);
    onUploadingChange?.(uploading);
  };

  const handleFile = async (file: File) => {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error("That file type will not work. Choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      toast.error("That photo is over 5 MB. Choose a smaller one.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setIsUploading(true);
    try {
      // apiClient forces a JSON content-type, so multipart goes through fetch
      const response = await fetch("/api/v1/upload", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.url) {
        throw new Error(data.error || "The photo didn't upload. Try again.");
      }
      onChange(data.url);
      toast.success("Photo added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The photo didn't upload. Try again.");
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        className="sr-only"
        aria-label="Upload item photo"
        // The button below opens the file picker, so this is not a second stop.
        tabIndex={-1}
        disabled={disabled || isUploading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />

      {value ? (
        <div className="relative aspect-video w-full max-w-sm overflow-hidden rounded-xl border border-outline bg-surface-container">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt="The photo you added"
            className="h-full w-full object-cover"
          />
          <Button
            type="button"
            size="icon-sm"
            variant="secondary"
            onClick={() => onChange("")}
            disabled={disabled || isUploading}
            aria-label="Remove photo"
            className="absolute right-2 top-2"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      <Button
        type="button"
        variant="outline"
        disabled={disabled || isUploading}
        onClick={() => inputRef.current?.click()}
      >
        {isUploading ? (
          <>
            <Loader2 className="animate-spin" aria-hidden="true" />
            Uploading…
          </>
        ) : (
          <>
            <ImagePlus aria-hidden="true" />
            {value ? "Replace photo" : "Add a photo"}
          </>
        )}
      </Button>
      <p className="text-label-sm text-on-surface-variant">
        JPG, PNG or WebP, up to 5 MB. It is kept when you save.
      </p>
    </div>
  );
}
