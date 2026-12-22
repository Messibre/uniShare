"use client";

import { CAMPUSES } from "@/lib/campuses";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const CAMPUS_ITEMS = CAMPUSES.map((campus) => ({
  value: campus.id as string | null,
  label: campus.name,
}));

/** "" means no campus. `allLabel` adds a first option that clears it. */
export function CampusSelect({
  id,
  value,
  onChange,
  allLabel,
  className,
  ...trigger
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  allLabel?: string;
  className?: string;
  /** For react-hook-form, so a missing campus can take focus. */
  ref?: React.Ref<HTMLButtonElement>;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}) {
  const items = allLabel
    ? [{ value: null, label: allLabel }, ...CAMPUS_ITEMS]
    : CAMPUS_ITEMS;
  return (
    <Select
      items={items}
      value={value || null}
      onValueChange={(next) => onChange(next ?? "")}
    >
      <SelectTrigger id={id} className={className} {...trigger}>
        <SelectValue placeholder="Select a campus" />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value ?? "all"} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
