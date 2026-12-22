// An in-memory stand-in for the Prisma calls the rental lifecycle makes. It
// interleaves concurrent transactions at every await, enforces
// rentals_no_overlap like Postgres, rolls a failed transaction back, and
// honours the item row lock. Payments and ledger entries follow Postgres too:
// unique txRef and idempotencyKey, ON CONFLICT DO NOTHING for skipDuplicates,
// and notifications keep dedupeKey unique the same way. Refunds are unique
// per payment and payout lines per rental. Only the query shapes
// lib/rentals, lib/payment-utils, lib/ledger, lib/settlement and
// lib/notifications use are understood.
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
    payments: [] as Row[],
    ledger: [] as Row[],
    users: [] as Row[],
    disputes: [] as Row[],
    audit: [] as Row[],
    refunds: [] as Row[],
    payouts: [] as Row[],
    payoutLines: [] as Row[],
    payoutAccounts: [] as Row[],
    notifications: [] as Row[],
  };
  /** Set to skip the item lock, to show the constraint alone holds. */
  const options = { skipItemLock: false };
  const locks = new Map<string, Promise<void>>();

  function client(undo: (() => void)[] | null, held: (() => void)[]) {
    const remember = (fn: () => void) => undo?.push(fn);
    const withItem = (r: Row) => ({ ...r, item: state.items.find((i) => i.id === r.itemId) });
    return {
      rental: {
        async findUnique({ where, include, select }: any) {
          await tick();
          const row = state.rentals.find((r) => r.id === where.id);
          if (!row) return null;
          if (select) {
            const { item, ...columns } = select;
            const found = pick(row, columns);
            if (item) found.item = pick(withItem(row).item ?? {}, item.select);
            return found;
          }
          const found: Row = include?.item ? withItem(row) : { ...row };
          if (include?.disputes) {
            found.disputes = state.disputes.filter((d) => d.rentalId === row.id).map((d) => ({ ...d }));
          }
          if (include?.renter) found.renter = state.users.find((u) => u.id === row.renterId) ?? null;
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
        async create({ data }: any) {
          await tick();
          const { statusLogs, ...columns } = data;
          const row: Row = {
            id: `rental_${state.rentals.length + 1}`,
            createdAt: new Date(),
            holdExpiresAt: null,
            returnedAt: null,
            deletedAt: null,
            ...columns,
          };
          state.rentals.push(row);
          remember(() => state.rentals.splice(state.rentals.indexOf(row), 1));
          if (statusLogs?.create) {
            const log = { id: `log_${state.logs.length + 1}`, rentalId: row.id, ...statusLogs.create };
            state.logs.push(log);
            remember(() => state.logs.splice(state.logs.indexOf(log), 1));
          }
          return { ...row };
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
        async count({ where }: any) {
          await tick();
          return state.logs.filter((l) => matches(l, where)).length;
        },
      },
      notification: {
        async createMany({ data, skipDuplicates }: any) {
          await tick();
          let count = 0;
          for (const entry of [].concat(data) as Row[]) {
            if (state.notifications.some((n) => n.dedupeKey === entry.dedupeKey)) {
              if (skipDuplicates) continue;
              throw new Error("Unique constraint failed on the fields: (`dedupeKey`)");
            }
            const row = { id: `n_${state.notifications.length + 1}`, readAt: null, ...entry };
            state.notifications.push(row);
            remember(() => state.notifications.splice(state.notifications.indexOf(row), 1));
            count += 1;
          }
          return { count };
        },
      },
      endUser: {
        async findMany({ where, select }: any) {
          await tick();
          return state.users
            .map((u) => ({ role: "STUDENT", deletedAt: null, isDemoAdmin: false, ...u }))
            .filter((u) => matches(u, where))
            .map((u) => pick(u, select));
        },
      },
      item: {
        async findUnique({ where }: any) {
          await tick();
          const row = state.items.find((i) => i.id === where.id);
          return row ? { ...row, owner: state.users.find((u) => u.id === row.ownerId) ?? null } : null;
        },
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
      payment: {
        async findFirst({ where, orderBy }: any) {
          await tick();
          const rows = state.payments.filter((p) => matches(p, where));
          if (orderBy?.createdAt === "asc") rows.sort((a, b) => a.createdAt - b.createdAt);
          return rows[0] ? { ...rows[0] } : null;
        },
        async findUnique({ where, include }: any) {
          await tick();
          const row = state.payments.find((p) =>
            where.id ? p.id === where.id : p.txRef === where.txRef,
          );
          if (!row) return null;
          if (!include?.rental) return { ...row };
          const rental = state.rentals.find((r) => r.id === row.rentalId);
          if (!rental) return { ...row, rental: null };
          const renter = state.users.find((u) => u.id === rental.renterId) ?? null;
          return { ...row, rental: { ...withItem(rental), renter } };
        },
        async updateMany({ where, data }: any) {
          await tick();
          const hit = state.payments.filter((p) => matches(p, where));
          for (const row of hit) {
            const before = { ...row };
            Object.assign(row, data);
            remember(() => Object.assign(row, before));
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
      ledgerEntry: {
        async createMany({ data, skipDuplicates }: any) {
          await tick();
          let count = 0;
          for (const entry of [].concat(data) as Row[]) {
            if (state.ledger.some((e) => e.idempotencyKey === entry.idempotencyKey)) {
              if (skipDuplicates) continue;
              throw new Error("Unique constraint failed on the fields: (`idempotencyKey`)");
            }
            const row = { id: `le_${state.ledger.length + 1}`, createdAt: new Date(), ...entry };
            state.ledger.push(row);
            remember(() => state.ledger.splice(state.ledger.indexOf(row), 1));
            count += 1;
          }
          return { count };
        },
        // `rental: { payoutLine: { is: null } }` is the one relation filter used.
        async findMany({ where = {} }: any) {
          await tick();
          const { rental, ...rest } = where;
          const unpaid = (e: Row) =>
            rental?.payoutLine?.is !== null || !state.payoutLines.some((l) => l.rentalId === e.rentalId);
          return state.ledger.filter((e) => matches(e, rest) && unpaid(e)).map((e) => ({ ...e }));
        },
      },
      refund: {
        async createMany({ data, skipDuplicates }: any) {
          await tick();
          let count = 0;
          for (const input of [].concat(data) as Row[]) {
            if (state.refunds.some((r) => r.paymentId === input.paymentId)) {
              if (skipDuplicates) continue;
              throw new Error("Unique constraint failed on the fields: (`paymentId`)");
            }
            const row = {
              id: `refund_${state.refunds.length + 1}`,
              status: "OWED",
              reference: null,
              sentById: null,
              sentAt: null,
              createdAt: new Date(),
              ...input,
            };
            state.refunds.push(row);
            remember(() => state.refunds.splice(state.refunds.indexOf(row), 1));
            count += 1;
          }
          return { count };
        },
        async findUnique({ where }: any) {
          await tick();
          const row = state.refunds.find((r) => r.id === where.id);
          return row ? { ...row } : null;
        },
        async findMany({ where }: any) {
          await tick();
          return state.refunds.filter((r) => matches(r, where)).map((r) => ({ ...r }));
        },
        async updateMany({ where, data }: any) {
          await tick();
          const hit = state.refunds.filter((r) => matches(r, where));
          for (const row of hit) {
            const before = { ...row };
            Object.assign(row, data);
            remember(() => Object.assign(row, before));
          }
          return { count: hit.length };
        },
      },
      payout: {
        async create({ data }: any) {
          await tick();
          const { lines, ...fields } = data;
          const row = {
            id: `payout_${state.payouts.length + 1}`,
            status: "OWED",
            reference: null,
            sentById: null,
            sentAt: null,
            createdAt: new Date(),
            ...fields,
          };
          for (const line of lines?.create ?? []) {
            if (state.payoutLines.some((l) => l.rentalId === line.rentalId)) {
              throw new Error("Unique constraint failed on the fields: (`rentalId`)");
            }
          }
          state.payouts.push(row);
          remember(() => state.payouts.splice(state.payouts.indexOf(row), 1));
          for (const line of lines?.create ?? []) {
            const added = { ...line, payoutId: row.id };
            state.payoutLines.push(added);
            remember(() => state.payoutLines.splice(state.payoutLines.indexOf(added), 1));
          }
          return { ...row };
        },
        async findUnique({ where, include }: any) {
          await tick();
          const row = state.payouts.find((p) => p.id === where.id);
          if (!row) return null;
          return include?.lines
            ? { ...row, lines: state.payoutLines.filter((l) => l.payoutId === row.id).map((l) => ({ ...l })) }
            : { ...row };
        },
        async updateMany({ where, data }: any) {
          await tick();
          const hit = state.payouts.filter((p) => matches(p, where));
          for (const row of hit) {
            const before = { ...row };
            Object.assign(row, data);
            remember(() => Object.assign(row, before));
          }
          return { count: hit.length };
        },
      },
      payoutAccount: {
        async findMany({ where }: any) {
          await tick();
          return state.payoutAccounts.filter((a) => matches(a, where)).map((a) => ({ ...a }));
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
    state.payments.length = 0;
    state.ledger.length = 0;
    state.users.length = 0;
    state.disputes.length = 0;
    state.audit.length = 0;
    state.refunds.length = 0;
    state.payouts.length = 0;
    state.payoutLines.length = 0;
    state.payoutAccounts.length = 0;
    state.notifications.length = 0;
    options.skipItemLock = false;
    locks.clear();
  }

  return { db, state, options, reset };
}
