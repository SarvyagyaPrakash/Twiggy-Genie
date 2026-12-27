"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AppHeader } from "@/components/AppHeader";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? "Login failed.");
        return;
      }
      router.push("/profile");
    } catch {
      setError("Network error while logging in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ed-shell min-h-screen">
      <AppHeader />
      <div
        className="ed-drip-divider"
        style={
          {
            "--drip-top": "#F9C623",
            "--drip-bottom": "#FAF5E6",
          } as React.CSSProperties
        }
        aria-hidden="true"
      />
      <main className="ed-enter mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-12">
        <div className="ed-card p-6 sm:p-8">
          <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
            SAFETABLE ACCOUNT
          </p>
          <h1 className="ed-serif mt-2 text-3xl font-black text-[#2A1E17] italic">Log in</h1>
          <p className="mt-1.5 text-sm text-[#4E3B30]">
            Sign in to manage your profile, saved orders, and MCP tokens.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-3 text-sm font-medium text-white"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="email"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A1E17]"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="ed-mono block text-xs font-bold tracking-wider text-[#2A1E17] uppercase"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A1E17]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 py-2.5 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3C2B22] active:scale-[0.98] disabled:opacity-60"
            >
              {submitting ? "Logging in..." : "Log in"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#4E3B30]">
            New here?{" "}
            <Link href="/signup" className="font-bold text-[#B62219] underline underline-offset-2">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
