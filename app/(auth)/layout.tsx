import Link from "next/link";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { ROUTES } from "@/lib/utils/constants";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-surface text-on-surface lg:grid-cols-2">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden lg:block">
        <Image
          src="/hero-students.png"
          alt="Two university students exchanging camera gear on a sunlit campus courtyard"
          fill
          priority
          sizes="50vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/30" />

        <div className="relative flex h-full flex-col justify-between p-10 xl:p-12">
          <Link
            href={ROUTES.HOME}
            className="inline-flex w-fit items-center gap-2 no-underline hover:no-underline"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon-192.png"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 rounded-lg"
            />
            <span className="text-body-lg font-semibold tracking-tight text-white">
              UniShare
            </span>
          </Link>

          <div className="max-w-md">
            <p className="text-balance text-h3 font-semibold leading-snug text-white">
              Rent gear from other students and from UniShare, or list what
              you are not using.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-label-sm font-medium text-white backdrop-blur-sm">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Only verified accounts can rent or list
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <div
        id="main"
        tabIndex={-1}
        className="flex min-h-screen flex-col items-center justify-center px-4 py-12 outline-none sm:px-6 lg:px-8"
      >
        <div className="w-full max-w-[26rem]">
          <Link
            href={ROUTES.HOME}
            className="mb-8 flex items-center justify-center gap-2 no-underline hover:no-underline lg:hidden"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon-192.png"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 rounded-lg"
            />
            <span className="text-h3 font-semibold tracking-tight text-on-surface">
              UniShare
            </span>
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
