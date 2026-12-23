import Link from "next/link";

export function AppHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          <svg aria-hidden="true" viewBox="0 0 28 28" className="h-7 w-7 text-teal-700" fill="none">
            <rect width="28" height="28" rx="7" fill="currentColor" />
            <path
              d="M8 14.5l4 4 8-8.5"
              stroke="#fff"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Twiggy Genie</span>
        </Link>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-2 text-sm sm:gap-3">
          <Link
            href="/genie"
            className="rounded-lg bg-teal-50 px-3 py-1.5 font-semibold text-teal-800 transition hover:bg-teal-100 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Genie Chat
          </Link>
          <Link
            href="/try"
            className="rounded-lg px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-100 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Try Guest
          </Link>
          <Link
            href="/profile"
            className="rounded-lg px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-100 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Profile
          </Link>
          <Link
            href="/orders"
            className="rounded-lg px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-100 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Orders
          </Link>
          <Link
            href="/connect"
            className="rounded-lg px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-100 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Connect AI
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-lg bg-teal-700 px-3 py-1.5 font-medium text-white transition hover:bg-teal-800 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Sign up
          </Link>
        </nav>
      </div>
    </header>
  );
}
