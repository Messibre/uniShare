import { cn } from "@/lib/utils";

export type Column = {
  label: string;
  /** Drawn in the header instead of the label, which screen readers still hear. */
  header?: React.ReactNode;
  className?: string;
};

/**
 * A table from md up. Below it, each row stacks into a block with its actions
 * in view. The roles are written out because display: block would drop them.
 */
export function AdminTable({
  caption,
  note,
  columns,
  children,
}: {
  caption: string;
  /** Shown above the rows, such as a key. */
  note?: React.ReactNode;
  columns: Column[];
  children: React.ReactNode;
}) {
  return (
    <>
      {note && <div className="pb-3 text-body-sm">{note}</div>}
      <table role="table" className="w-full text-left text-body-sm max-md:block">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="max-md:hidden">
          <tr role="row">
            {columns.map(({ label, header, className }) => (
              <th
                key={label}
                role="columnheader"
                scope="col"
                className={cn(
                  "py-2 pr-4 align-bottom text-label-sm font-medium text-on-surface-variant last:pr-0",
                  className,
                )}
              >
                {header ? (
                  <>
                    <span className="sr-only">{label}</span>
                    {header}
                  </>
                ) : (
                  label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="border-b border-outline max-md:block">
          {children}
        </tbody>
      </table>
    </>
  );
}

export function AdminRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <tr
      role="row"
      className={cn("border-t border-outline max-md:block max-md:space-y-2 max-md:py-4", className)}
    >
      {children}
    </tr>
  );
}

export function AdminCell({
  label,
  children,
  className,
  header,
}: {
  /** Said before the value where there is no header row to say it. */
  label?: string;
  children: React.ReactNode;
  className?: string;
  /** The cell that names the row. */
  header?: boolean;
}) {
  const Tag = header ? "th" : "td";
  return (
    <Tag
      role={header ? "rowheader" : "cell"}
      scope={header ? "row" : undefined}
      className={cn(
        "align-middle font-normal max-md:block md:py-3 md:pr-4 md:last:pr-0",
        className,
      )}
    >
      {label && <span className="text-on-surface-variant md:hidden">{label}: </span>}
      {children}
    </Tag>
  );
}
