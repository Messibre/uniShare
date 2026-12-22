"use client";

import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { useAdminAttention } from "@/lib/hooks/useAdmin";
import { AdminAttentionQueue, waitingGroups } from "./AdminAttentionQueue";
import { AdminLists } from "./AdminLists";
import { AdminNumbers } from "./AdminNumbers";
import { focusLists, goTo, useAdminParams } from "./params";

function title(groups: number | null) {
  if (groups === null) return "Needs an admin";
  if (groups === 0) return "Nothing needs an admin";
  return `${groups} ${groups === 1 ? "thing needs" : "things need"} an admin`;
}

export function AdminOverview() {
  const { data, isPending } = useAdminAttention();
  const { search } = useAdminParams();
  const waiting = data ? waitingGroups(data).reduce((sum, g) => sum + data[g.key], 0) : null;

  // A shortcut opens a list further down this page. Wait until the list shows
  // what was asked for, then take the reader there.
  const target = useRef<string | null>(null);
  const [, setJumps] = useState(0);
  useEffect(() => {
    if (target.current === null || target.current !== search) return;
    target.current = null;
    focusLists();
  });
  const open = (next: string) => {
    target.current = next;
    setJumps((n) => n + 1);
    if (next !== search) goTo(next);
  };

  return (
    <>
      <PageHeader title={title(waiting)} />
      {/* What follows waits for the queue, so nothing jumps when it arrives. */}
      <div className={isPending ? "min-h-svh" : undefined}>
        <AdminAttentionQueue onOpen={open} />
        {!isPending && (
          <>
            <AdminNumbers onOpen={open} />
            <AdminLists />
          </>
        )}
      </div>
    </>
  );
}
