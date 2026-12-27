import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b-[1.5px] border-[#2A1E17] bg-[#F9C623]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:min-h-[64px]">
        <Link
          href="/"
          className="flex items-center gap-2 leading-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
        >
          <BrandLogo size={60} />
          <span className="ed-serif text-lg font-black tracking-tight text-[#2A1E17] italic sm:text-xl">
            Twiggy Genie
          </span>
        </Link>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-2">
          <Link
            href="/genie"
            className="inline-flex min-h-[38px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-1 font-semibold text-[#2A1E17] transition hover:bg-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Genie Chat
          </Link>
          <Link
            href="/try"
            className="inline-flex min-h-[38px] items-center rounded-full px-2.5 py-1 font-medium text-[#2A1E17] transition hover:bg-[#2A1E17]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Try Guest
          </Link>
          <Link
            href="/profile"
            className="inline-flex min-h-[38px] items-center rounded-full px-2.5 py-1 font-medium text-[#2A1E17] transition hover:bg-[#2A1E17]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Profile
          </Link>
          <Link
            href="/orders"
            className="inline-flex min-h-[38px] items-center rounded-full px-2.5 py-1 font-medium text-[#2A1E17] transition hover:bg-[#2A1E17]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Orders
          </Link>
          <Link
            href="/connect"
            className="inline-flex min-h-[38px] items-center rounded-full px-2.5 py-1 font-medium text-[#2A1E17] transition hover:bg-[#2A1E17]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Connect AI
          </Link>
          <Link
            href="/proof"
            className="inline-flex min-h-[38px] items-center rounded-full border border-[#2A1E17] bg-[#3FA688] px-2.5 py-1 font-bold text-[#10261F] transition hover:bg-[#4eb596] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Proof Board
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-[38px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-1 font-semibold text-[#2A1E17] transition hover:bg-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="inline-flex min-h-[38px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3.5 py-1 font-semibold text-[#FAF5E6] transition hover:bg-[#3C2B22] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17]"
          >
            Sign up
          </Link>
        </nav>
      </div>
    </header>
  );
}
