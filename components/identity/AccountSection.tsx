/** One part of the profile or settings page: what it is on the left, the controls on the right. */
export function AccountSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-20 grid-cols-1 gap-x-16 gap-y-5 border-t border-outline py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
    >
      <div>
        <h2 id={`${id}-title`}>{title}</h2>
        {description && (
          <p className="mt-1 max-w-[48ch] text-body-sm text-pretty text-on-surface-variant">
            {description}
          </p>
        )}
      </div>
      <div className="max-w-xl">{children}</div>
    </section>
  );
}
