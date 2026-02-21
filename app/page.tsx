import Link from "next/link";

export default function HomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      {/* Background */}
      <div className="absolute inset-0">
        <div className="absolute -top-24 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-white/5 blur-3xl" />
        <div className="absolute -left-24 top-24 h-[420px] w-[420px] rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="absolute -right-24 top-52 h-[420px] w-[420px] rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(99,102,241,.18),transparent_42%),radial-gradient(circle_at_80%_10%,rgba(34,211,238,.14),transparent_45%),radial-gradient(circle_at_50%_90%,rgba(59,130,246,.10),transparent_50%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(7,10,18,0.4),rgba(7,10,18,1))]" />
      </div>

      <div className="relative mx-auto flex max-w-6xl flex-col items-center px-6 py-10">
        {/* Top bar */}
        <div className="flex w-full items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-white/10 backdrop-blur border border-white/10">
              <span className="text-lg">🤖</span>
            </div>
            <span className="font-semibold tracking-tight">AI Waiter</span>
          </div>
          <div className="text-xs text-white/60">v2.0</div>
        </div>

        {/* Hero */}
        <div className="mt-16 grid w-full grid-cols-1 gap-10 md:grid-cols-2 md:items-center">
          <div>
            <div className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70 backdrop-blur">
              NEW v2.0 RELEASED
            </div>
            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
              AI-Powered <span className="text-indigo-300">Restaurant</span> Assistant
            </h1>
            <p className="mt-4 max-w-xl text-white/65">
              Upload your menu. Chat naturally. Get recommendations as selectable cards. Build an order in one click.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/chat"
                className="rounded-2xl bg-indigo-500/90 px-5 py-3 text-center font-medium shadow-lg shadow-indigo-500/20 hover:bg-indigo-500"
              >
                Start
              </Link>
              <a
                href="#how"
                className="rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-center font-medium text-white/85 backdrop-blur hover:bg-white/10"
              >
                See how it works
              </a>
            </div>

            <div id="how" className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { t: "Upload Menu", d: "Excel file, session-only." },
                { t: "Smart Chat", d: "On-topic guard + context." },
                { t: "Order Builder", d: "Cards → add items fast." }
              ].map((x) => (
                <div key={x.t} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                  <div className="text-sm font-semibold">{x.t}</div>
                  <div className="mt-1 text-xs text-white/60">{x.d}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Preview panel */}
          <div className="relative">
            <div className="absolute -inset-6 rounded-[40px] bg-indigo-500/10 blur-2xl" />
            <div className="relative rounded-[32px] border border-white/10 bg-white/5 p-5 backdrop-blur shadow-2xl shadow-black/40">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold">AI Assistant</div>
                <div className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70">
                  System Ready
                </div>
              </div>

              <div className="mt-5 space-y-3">
                <div className="ml-auto max-w-[80%] rounded-2xl bg-indigo-500/30 px-4 py-3 text-sm text-white/90">
                  I'm craving something spicy. What do you recommend?
                </div>
                <div className="max-w-[80%] rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">
                  Here are 3 spicy options from your menu. Want vegetarian or seafood?
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {["Volcano Dumplings", "Chili Shrimp"].map((name) => (
                    <div
                      key={name}
                      className="rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur hover:bg-white/10"
                    >
                      <div className="text-sm font-semibold">{name}</div>
                      <div className="mt-1 text-xs text-white/60">Tap to add</div>
                    </div>
                  ))}
                </div>

                <div className="mt-2 rounded-2xl border border-white/10 bg-white/5 p-3 text-xs text-white/60">
                  Upload your menu to try it live.
                </div>
              </div>
            </div>

            <div className="pointer-events-none absolute -bottom-6 -right-4 h-24 w-24 rounded-full bg-cyan-400/10 blur-2xl animate-floaty" />
          </div>
        </div>
      </div>
    </main>
  );
}
