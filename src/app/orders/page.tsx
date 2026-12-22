import { AppHeader } from "@/components/AppHeader";

export default function OrdersPage() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h1 className="text-2xl font-bold text-slate-900">Your Orders</h1>
          <p className="mt-2 text-sm text-slate-600">
            Order history and live simulator tracking will be wired up in STEP 8.
          </p>
        </div>
      </main>
    </div>
  );
}
