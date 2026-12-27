import { AppHeader } from "@/components/AppHeader";
import { ProofBoard } from "@/components/proof/ProofBoard";
import { loadLatestEvalSummaryFromDisk } from "@/lib/proof/evals";
import { loadProofFactsFromDisk } from "@/lib/proof/facts";

export const dynamic = "force-static";

export default function ProofPage() {
  const facts = loadProofFactsFromDisk();
  const evalData = loadLatestEvalSummaryFromDisk();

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
      <main className="ed-enter pb-10">
        <ProofBoard facts={facts} evalData={evalData} />
      </main>
    </div>
  );
}
