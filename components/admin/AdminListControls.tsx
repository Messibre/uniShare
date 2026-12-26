"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { EmptyState, ErrorState, Notice } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAdminParams } from "./params";
import { RowsSkeleton } from "./skeletons";

const SERVER_PAGE = 20;
const MAX_REOPENED = 10;

type Option = { value: string; label: string };

/** The search, filter and order of one list, read from the address. */
export function useListState(sorts: readonly Option[], filters: readonly Option[] = []) {
  const { get, set } = useAdminParams();
  const known = (options: readonly Option[], value: string) =>
    options.find((o) => o.value === value)?.value ?? options[0]?.value ?? "";
  return {
    q: get("q"),
    sort: known(sorts, get("sort")),
    filter: known(filters, get("status")),
    setQ: (q: string) => set({ q, pages: null }),
    setSort: (sort: string) => set({ sort: sort === sorts[0].value ? null : sort, pages: null }),
    setFilter: (filter: string) =>
      set({ status: filter === filters[0].value ? null : filter, pages: null }, "push"),
    clear: () => set({ q: null, status: null, pages: null }, "push"),
  };
}

/** Sends what is typed 300 ms after the last key. Follows the address when that changes. */
export function SearchBox({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  const [input, setInput] = useState(value);
  const [sent, setSent] = useState(value);
  if (value !== sent) {
    setSent(value);
    setInput(value);
  }
  useEffect(() => {
    const text = input.trim();
    if (text === sent) return;
    const timer = setTimeout(() => {
      setSent(text);
      onChange(text);
    }, 300);
    return () => clearTimeout(timer);
  }, [input, sent, onChange]);

  return (
    <div className="relative w-full md:max-w-sm">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-on-surface-variant"
        aria-hidden="true"
      />
      <Input
        type="search"
        placeholder={placeholder}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        className="pl-9"
        aria-label={label}
      />
    </div>
  );
}

export function OptionSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
  className?: string;
}) {
  return (
    <Select items={options} value={value} onValueChange={(next) => onChange(next ?? options[0].value)}>
      <SelectTrigger className={cn("md:w-44", className)} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ListToolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-5 grid grid-cols-2 gap-2 *:first:col-span-2 md:flex md:*:first:mr-auto">
      {children}
    </div>
  );
}

type ListQuery<Row> = {
  data: Row[] | undefined;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  isFetchNextPageError: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  refetch: () => unknown;
  fetchNextPage: () => unknown;
};

/**
 * The states every admin list has: loading, failed, empty, and rows with a
 * way to more. How many pages are open is in the address, so a reload or the
 * back button opens as many again.
 */
export function AdminList<Row>({
  query,
  noun,
  empty,
  filtered,
  onClear,
  children,
}: {
  query: ListQuery<Row>;
  /** What a row is: ["user", "users"]. */
  noun: [one: string, many: string];
  empty: { title: string; description?: string; action?: React.ReactNode };
  filtered: boolean;
  onClear?: () => void;
  children: (rows: Row[]) => React.ReactNode;
}) {
  const { get, set } = useAdminParams();
  const rows = query.data ?? [];
  const open = Math.max(1, Math.ceil(rows.length / SERVER_PAGE));
  const wanted = Math.min(Number(get("pages")) || 1, MAX_REOPENED);
  const { hasNextPage, isFetching, isFetchNextPageError, isPlaceholderData, fetchNextPage } = query;
  const more = wanted > open && hasNextPage && !isFetching && !isFetchNextPageError && !isPlaceholderData;
  useEffect(() => {
    if (more) fetchNextPage();
  }, [more, fetchNextPage]);

  if (query.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Loading {noun[1]}</span>
        <RowsSkeleton />
      </div>
    );
  }
  if (query.isError && !query.data) {
    return (
      <ErrorState
        title={`The ${noun[1]} didn't load`}
        onRetry={query.refetch}
        retrying={query.isFetching}
      />
    );
  }

  const shown = `${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? noun[0] : noun[1]}`;
  return (
    <>
      <p role="status" className="sr-only">
        {isPlaceholderData ? "Loading" : `${shown} shown${hasNextPage ? ", there are more" : ""}`}
      </p>
      {query.isError && !isFetchNextPageError && (
        <Notice
          tone="warning"
          className="mb-4"
          action={
            <Button size="sm" variant="outline" onClick={() => query.refetch()}>
              Try again
            </Button>
          }
        >
          This list may be out of date. The last refresh failed.
        </Notice>
      )}
      {rows.length === 0 ? (
        filtered ? (
          <EmptyState
            title={`No ${noun[1]} match`}
            description="Try another word or another filter."
            action={
              onClear && (
                <Button variant="outline" onClick={onClear}>
                  Show all {noun[1]}
                </Button>
              )
            }
          />
        ) : (
          <EmptyState {...empty} />
        )
      ) : (
        <div aria-busy={isPlaceholderData} className={cn(isPlaceholderData && "opacity-60")}>
          {children(rows)}
        </div>
      )}
      {rows.length > 0 && hasNextPage && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            disabled={query.isFetchingNextPage}
            onClick={() => {
              if (isFetchNextPageError || open >= MAX_REOPENED) fetchNextPage();
              else set({ pages: String(open + 1) });
            }}
          >
            {query.isFetchingNextPage ? "Loading…" : "Show more"}
          </Button>
          {isFetchNextPageError && (
            <p role="alert" className="text-body-sm text-error">
              The next {noun[1]} didn&apos;t load. Try again.
            </p>
          )}
        </div>
      )}
    </>
  );
}
