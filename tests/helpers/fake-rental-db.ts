// An in-memory stand-in for the Prisma calls the rental lifecycle makes. It
// interleaves concurrent transactions at every await, enforces
// rentals_no_overlap like Postgres, rolls a failed transaction back, and
// honours the item row lock. Only the query shapes lib/rentals uses are
// understood.
import { BLOCKING_STATUSES } from "@/lib/rentals/transitions";

type Row = Record<string, any>;
type Where = Record<string, any>;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function matchValue(value: any, cond: any): boolean {
  if (cond === null) return value === null || value === undefined;
  if (typeof cond !== "object" || cond instanceof Date) {
    return value instanceof Date && cond instanceof Date
      ? value.getTime() === cond.getTime()
      : value === cond;
  }
  const v = value instanceof Date ? value.getTime() : value;
  const n = (x: any) => (x instanceof Date ? x.getTime() : x);
  if ("in" in cond && !cond.in.includes(value)) return false;
  if ("not" in cond && matchValue(value, cond.not)) return false;
  if ("lt" in cond && !(v !== null && v < n(cond.lt))) return false;
  if ("lte" in cond && !(v !== null && v <= n(cond.lte))) return false;
  if ("gt" in cond && !(v !== null && v > n(cond.gt))) return false;
  if ("gte" in cond && !(v !== null && v >= n(cond.gte))) return false;
  if ("none" in cond && (value ?? []).some((child: Row) => matches(child, cond.none))) return false;
  return true;
}

export function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === "AND") return (cond as Where[]).every((w) => matches(row, w));
    if (key === "OR") return (cond as Where[]).some((w) => matches(row, w));
    if (key === "NOT") return ([] as Where[]).concat(cond).every((w) => !matches(row, w));
    return matchValue(row[key], cond);
  });
}

const overlaps = (a: Row, b: Row) => a.startDate < b.endDate && b.startDate < a.endDate;
const blocks = (r: Row) =>
  (BLOCKING_STATUSES as readonly string[]).includes(r.status) && !r.returnedAt && !r.deletedAt;

function pick(row: Row, select?: Record<string, boolean>) {
  if (!select) return { ...row };
  return Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]));
}

export function createFakeRentalDb() {
  const state = {
    rentals: [] as Row[],
    items: [] as Row[],
    blocks: [] as Row[],
    logs: [] as Row[],
    disputes: [] as Row[],
    audit: [] as Row[],
  };
  /** Set to skip the item lock, to show the constraint alone holds. */
  const options = { skipItemLock: false };
  const locks = new Map<string, Promise<void>>();

  function client(undo: (() => void)[] | null, held: (() => void)[]) {
    const remember = (fn: () => void) => undo?.push(fn);
    const withItem = (r: Row) => ({ ...r, item: state.items.find((i) => i.id === r.itemId) });
    return {
      rental: {
        async findUnique({ where, include }: any) {
          await tick();
          const row = state.rentals.find((r) => r.id === where.id);
          if (!row) return null;
          const found: Row = include?.item ? withItem(row) : { ...row };
          if (include?.disputes) {
            found.disputes = state.disputes.filter((d) => d.rentalId === row.id).map((d) => ({ ...d }));
          }
          return found;
        },
        async findFirst({ where, select }: any) {
          await tick();
          const row = state.rentals.find((r) => matches(r, where));
          return row ? pick(row, select) : null;
        },
        async findMany({ where, select, take }: any) {
          await tick();
          return state.rentals
            .filter((r) => matches(r, where))
            .slice(0, take ?? Infinity)
            .map((r) => pick(r, select));
        },
        async count({ where }: any) {
          await tick();
          return state.rentals.filter((r) => matches(r, where)).length;
        },
        async updateMany({ where, data }: any) {
          await tick();
          const hit = state.rentals.filter((r) => matches(r, where));
          for (const row of hit) {
            const before = { ...row };
            Object.assign(row, data);
            const clash = blocks(row)
              ? state.rentals.find(
                  (o) => o !== row && o.itemId === row.itemId && blocks(o) && overlaps(o, row),
                )
              : undefined;
            if (clash) {
              Object.assign(row, before);
              throw new Error(
                'conflicting key value violates exclusion constraint "rentals_no_overlap"',
              );
            }
            remember(() => Object.assign(row, before));
          }
          return { count: hit.length };
        },
      },
      rentalStatusLog: {
        async create({ data }: any) {
          await tick();
          const log = { id: `log_${state.logs.length + 1}`, ...data };
          state.logs.push(log);
          remember(() => state.logs.splice(state.logs.indexOf(log), 1));
          return log;
        },
      },
      item: {
        async updateMany({ where, data }: any) {
          await tick();
          const hit = state.items.filter((i) => matches(i, where));
          for (const item of hit) {
            const before = { ...item };
            Object.assign(item, data);
            remember(() => Object.assign(item, before));
          }
          return { count: hit.length };
        },
      },
      dispute: {
        async create({ data }: any) {
          await tick();
          const row = {
            id: `dispute_${state.disputes.length + 1}`,
            status: "OPEN",
            createdAt: new Date(),
            ...data,
          };
          state.disputes.push(row);
          remember(() => state.disputes.splice(state.disputes.indexOf(row), 1));
          return { ...row };
        },
        async findFirst({ where }: any) {
          await tick();
          const row = state.disputes.find((d) => matches(d, where));
          return row ? { ...row } : null;
        },
        async findUnique({ where }: any) {
          await tick();
          const row = state.disputes.find((d) => d.id === where.id);
          return row ? { ...row } : null;
        },
        async count({ where }: any) {
          await tick();
          return state.disputes.filter((d) => matches(d, where)).length;
        },
        async updateMany({ where, data }: any) {
          await tick();
          const hit = state.disputes.filter((d) => matches(d, where));
          for (const row of hit) {
            const before = { ...row };
            Object.assign(row, data);
            remember(() => Object.assign(row, before));
          }
          return { count: hit.length };
        },
      },
      adminAuditLog: {
        async create({ data }: any) {
          await tick();
          const row = { id: `audit_${state.audit.length + 1}`, ...data };
          state.audit.push(row);
          remember(() => state.audit.splice(state.audit.indexOf(row), 1));
          return row;
        },
      },
      availabilityBlock: {
        async findFirst({ where }: any) {
          await tick();
          return state.blocks.find((b) => matches(b, where)) ?? null;
        },
      },
      // Only the item lock: SELECT ... FROM items WHERE id = $1 FOR UPDATE.
      async $queryRaw(_sql: TemplateStringsArray, itemId: string) {
        if (options.skipItemLock) return [];
        const previous = locks.get(itemId) ?? Promise.resolve();
        let release!: () => void;
        const mine = new Promise<void>((resolve) => (release = resolve));
        locks.set(itemId, previous.then(() => mine));
        held.push(release);
        await previous;
        return [{ id: itemId }];
      },
    };
  }

  const db = {
    ...client(null, []),
    async $transaction(fn: (tx: ReturnType<typeof client>) => Promise<any>) {
      const undo: (() => void)[] = [];
      const held: (() => void)[] = [];
      try {
        return await fn(client(undo, held));
      } catch (error) {
        for (const revert of undo.reverse()) revert();
        throw error;
      } finally {
        for (const release of held) release();
      }
    },
  };

  function reset() {
    state.rentals.length = 0;
    state.items.length = 0;
    state.blocks.length = 0;
    state.logs.length = 0;
    state.disputes.length = 0;
    state.audit.length = 0;
    options.skipItemLock = false;
    locks.clear();
  }

  return { db, state, options, reset };
}
