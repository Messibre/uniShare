"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { CATEGORY_CELL, FILTER_BAR, SEARCH_CELL, type Filters } from "@/components/items/browse";
import { CampusSelect } from "@/components/items/CampusSelect";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ITEM_CATEGORIES } from "@/lib/utils/constants";

const CELL_TRIGGER =
  "border-0 bg-transparent focus-visible:-outline-offset-2 data-[size=default]:h-12";

const CATEGORY_OPTIONS = [
  { value: null, label: "All categories" },
  ...ITEM_CATEGORIES.map((category) => ({ value: category as string | null, label: category })),
];

export function BrowseFilters({
  filters,
  onChange,
}: {
  filters: Filters;
  /** `typing` marks a change made while typing, which is not a step to go back to. */
  onChange: (next: Partial<Filters>, options?: { typing?: boolean }) => void;
}) {
  const [text, setText] = useState(filters.search);
  const input = useRef<HTMLInputElement>(null);
  // The search the address last held. It tells a change made elsewhere, such
  // as the back button, from the text still being typed here.
  const settled = useRef(filters.search);

  const settle = (next: string, options?: { typing?: boolean }) => {
    settled.current = next;
    if (next !== filters.search) onChange({ search: next }, options);
  };
  const latestSettle = useRef(settle);
  useEffect(() => {
    latestSettle.current = settle;
  });

  useEffect(() => {
    if (filters.search === settled.current) return;
    settled.current = filters.search;
    setText(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const next = text.trim();
    if (next === settled.current) return;
    const timer = setTimeout(() => latestSettle.current(next, { typing: true }), 400);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const clear = () => {
    setText("");
    settle("");
    input.current?.focus();
  };

  return (
    <div role="search" aria-label="Find gear" className={FILTER_BAR}>
      <div className={SEARCH_CELL}>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-on-surface-variant"
        />
        <label htmlFor="item-search" className="sr-only">
          Search by name or description
        </label>
        <input
          ref={input}
          id="item-search"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-keyshortcuts="Control+K Meta+K"
          placeholder="Camera, calculator, tent"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") settle(text.trim());
            else if (event.key === "Escape" && text) clear();
          }}
          className="h-12 border-0 bg-transparent py-0 pr-12 pl-10 focus-visible:-outline-offset-2 [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Clear search"
            onClick={clear}
            className="absolute top-0.5 right-0.5"
          >
            <X aria-hidden="true" />
          </Button>
        ) : (
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3.5 hidden -translate-y-1/2 font-sans text-label-sm font-normal text-on-surface-variant lg:pointer-fine:block"
          >
            Ctrl K
          </kbd>
        )}
      </div>

      <div className={CATEGORY_CELL}>
        <label htmlFor="category-filter" className="sr-only">
          Category
        </label>
        <Select
          items={CATEGORY_OPTIONS}
          value={filters.category || null}
          onValueChange={(next) => onChange({ category: next ?? "" })}
        >
          <SelectTrigger id="category-filter" className={CELL_TRIGGER}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORY_OPTIONS.map(({ value, label }) => (
              <SelectItem key={label} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="min-w-0">
        <label htmlFor="campus-filter" className="sr-only">
          Campus
        </label>
        <CampusSelect
          id="campus-filter"
          value={filters.campus}
          onChange={(campus) => onChange({ campus })}
          allLabel="All campuses"
          className={CELL_TRIGGER}
        />
      </div>
    </div>
  );
}
