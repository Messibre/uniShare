import Link from "next/link";
import { CopyButton } from "@/components/shared/CopyButton";
import { campusName } from "@/lib/campuses";
import type { Rental } from "@/lib/hooks/useRentals";
import { sharesPhoneNumbers } from "@/lib/rentals/transitions";
import { ROUTES } from "@/lib/utils/constants";
import { isOver, type Turn } from "./turn";

type Person = NonNullable<Rental["renter"]>;

/** Where the two people meet, and how each reaches the other. */
export function Meeting({
  rental,
  turn,
  ownPhone,
}: {
  rental: Rental;
  turn: Turn;
  ownPhone?: string | null;
}) {
  const campus = campusName(rental.item?.campusId);
  const point = rental.item?.meetingPoint;
  const platform = rental.item?.ownerType === "PLATFORM";
  const shared = sharesPhoneNumbers(rental.status);
  const { viewer, stage } = turn;
  const people = [
    { role: "Owner", person: rental.owner, show: viewer === "RENTER" || viewer === "ADMIN" },
    { role: "Renter", person: rental.renter, show: viewer !== "RENTER" },
  ].filter((p) => p.show && p.person);

  return (
    <section aria-labelledby="meeting">
      <h2 id="meeting">Place and people</h2>
      <dl className="mt-3 divide-y divide-outline border-y border-outline">
        <Row term="Place">
          {campus || point ? (
            <>
              <span className="block font-medium">{campus ?? point}</span>
              {campus && point && <span className="block text-on-surface-variant">{point}</span>}
            </>
          ) : (
            <span className="text-on-surface-variant">
              This listing names no meeting point. Agree on one together.
            </span>
          )}
        </Row>
        {people.map(({ role, person }) => (
          <Row key={role} term={role}>
            <span className="block font-medium">
              {role === "Owner" && platform ? "UniShare" : person!.fullName}
            </span>
            {role === "Owner" && platform && (
              <span className="block text-on-surface-variant">{person!.fullName} answers for UniShare</span>
            )}
            <Contact person={person!} shared={shared} over={isOver(stage)} />
          </Row>
        ))}
      </dl>
      {shared && viewer !== "ADMIN" && !isOver(stage) && ownPhone === "" && (
        <p className="mt-3 text-body-sm text-on-surface-variant">
          You have no phone number on your account, so they can&apos;t call you.{" "}
          <Link href={`${ROUTES.PROFILE}#details`}>Add your number</Link>
        </p>
      )}
    </section>
  );
}

function Contact({ person, shared, over }: { person: Person; shared: boolean; over: boolean }) {
  return (
    <>
      {person.phone ? (
        <span className="flex items-center gap-1">
          <a href={`tel:${person.phone.replace(/\s/g, "")}`} className="py-2.5 tabular">
            {person.phone}
          </a>
          <CopyButton value={person.phone} label="phone number" />
        </span>
      ) : (
        // Once it is over, a number that never showed isn't worth a word.
        (shared || !over) && (
          <span className="block text-on-surface-variant">
            {shared
              ? "No phone number on this account."
              : "The phone number shows once the rental is paid."}
          </span>
        )
      )}
      <a href={`mailto:${person.email}`} className="block py-2.5 break-all">
        {person.email}
      </a>
    </>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 py-3">
      <dt className="text-body-sm text-on-surface-variant">{term}</dt>
      <dd className="text-body-sm">{children}</dd>
    </div>
  );
}
