"use client";

import { useCallback, useState } from "react";
import {
  Armchair,
  Calculator,
  Camera,
  Package,
  Shirt,
  Speaker,
  Volleyball,
  type LucideIcon,
} from "lucide-react";
import type { ItemCategory } from "@/lib/utils/constants";
import { photoSrcSet } from "@/lib/image-url";
import { cn } from "@/lib/utils";

const CATEGORY_ICONS: Record<ItemCategory, LucideIcon> = {
  Electronics: Camera,
  Academic: Calculator,
  Sports: Volleyball,
  Furniture: Armchair,
  "Event Gear": Speaker,
  Clothing: Shirt,
  Other: Package,
};

/** Stands in for a missing photo: the kind of thing it is, on a shelf. */
export function GearPlaceholder({
  category,
  label,
  className,
}: {
  category?: string | null;
  label?: string;
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[category as ItemCategory] ?? Package;
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label ? `${label}, no photo` : undefined}
      aria-hidden={label ? undefined : true}
      className={cn(
        "flex h-full w-full flex-col items-center justify-end overflow-hidden bg-surface-container text-on-surface-variant",
        className,
      )}
    >
      <Icon className="h-1/2 max-h-28 w-1/2" strokeWidth={0.75} aria-hidden="true" />
      <span aria-hidden="true" className="hatch mt-[3%] h-1/4 w-full border-t border-outline" />
    </div>
  );
}

type SafeImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> & {
  src?: string | null;
  alt: string;
  /** Picks the drawing shown when there is no photo or it fails to load. */
  category?: string | null;
  fallbackClassName?: string;
  /** How wide it is drawn, so a phone never loads a photo made for a desktop. */
  sizes: string;
};

export function SafeImage({
  src,
  alt,
  category,
  className,
  fallbackClassName,
  loading = "lazy",
  ...props
}: SafeImageProps) {
  // First the resized copies can fail, then the original.
  const [failed, setFailed] = useState<{ src: string; original: boolean } | null>(null);
  const srcSet = src && failed?.src !== src ? photoSrcSet(src) : undefined;
  const onFail = useCallback(
    () => src && setFailed({ src, original: !srcSet }),
    [src, srcSet],
  );

  // A photo can fail before React attaches onError, so check it on mount too.
  const checkLoaded = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth === 0 && img.currentSrc) onFail();
    },
    [onFail],
  );

  if (!src || (failed?.src === src && failed.original)) {
    return (
      <GearPlaceholder category={category} label={alt || undefined} className={fallbackClassName} />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={checkLoaded}
      src={src}
      srcSet={srcSet}
      alt={alt}
      loading={loading}
      className={className}
      onError={onFail}
      {...props}
    />
  );
}
