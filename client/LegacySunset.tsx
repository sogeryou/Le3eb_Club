export default function LegacySunset() {
  return (
    <main className="min-h-screen bg-canvas text-ink p-6">
      <div className="max-w-2xl mx-auto bg-surface-1 border border-line rounded-3xl p-8 space-y-4 backdrop-blur-xl">
        <h1 className="text-3xl font-black">Legacy Demo Retired</h1>
        <p className="text-sm text-ink-2 leading-relaxed">
          The legacy demo page is no longer available because it depended on simulated data flows.
          Use the real portals below.
        </p>
        <div className="grid gap-3 pt-2">
          <a
            href="/"
            className="px-4 py-3 rounded-xl bg-brand hover:bg-brand/90 text-center font-bold text-white"
          >
            Go to Client Portal
          </a>
          <a
            href="/admin"
            className="px-4 py-3 rounded-xl bg-surface-1 border border-line hover:bg-surface-2 text-center font-bold text-ink"
          >
            Go to Admin Portal
          </a>
        </div>
      </div>
    </main>
  );
}
