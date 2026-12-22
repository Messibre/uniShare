export type LegalSection = { id: string; title: string; body: React.ReactNode };

/**
 * A long page of rules: numbered sections to read, and a list to jump to one.
 * The numbers match the list, so people can point at "section 6".
 */
export function LegalPage({
  title,
  intro,
  updated,
  sections,
}: {
  title: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 lg:px-6 lg:py-14">
      <header>
        <h1 className="text-title">{title}</h1>
        <p className="mt-3 max-w-[60ch] text-body-lg text-pretty text-on-surface-variant">
          {intro}
        </p>
        <p className="mt-3 text-body-sm text-on-surface-variant">Last updated: {updated}</p>
      </header>

      <div className="mt-8 grid gap-x-16 gap-y-10 border-t border-outline pt-6 lg:mt-12 lg:grid-cols-[16rem_minmax(0,1fr)] lg:pt-10">
        <nav aria-labelledby="on-this-page" className="self-start lg:sticky lg:top-8">
          <h2 id="on-this-page" className="text-h3">
            On this page
          </h2>
          <ol className="mt-2 max-lg:columns-2 max-lg:gap-x-4">
            {sections.map(({ id, title }, i) => (
              <li key={id} className="break-inside-avoid">
                <a
                  href={`#${id}`}
                  className="flex min-h-11 items-center gap-2 py-1 text-body-sm sm:gap-3 text-on-surface-variant hover:text-on-surface lg:min-h-9"
                >
                  <span className="w-5 shrink-0 tabular">{i + 1}</span>
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="max-w-[68ch] max-lg:border-t max-lg:border-outline max-lg:pt-8">
          {sections.map(({ id, title, body }, i) => (
            <section
              key={id}
              id={id}
              aria-labelledby={`${id}-title`}
              className="-scroll-mt-12 border-outline not-first:mt-10 not-first:border-t not-first:pt-10"
            >
              <h2 id={`${id}-title`} className="flex gap-3">
                <span className="tabular text-on-surface-variant">{i + 1}</span>
                {title}
              </h2>
              <div className="mt-3 space-y-3 text-pretty text-on-surface-variant [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-on-surface [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ul]:marker:text-input">
                {body}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
