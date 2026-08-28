import Link from "next/link";
import { ArrowRight, Database, Layers, Sparkles } from "lucide-react";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/80 bg-background/80 backdrop-blur-md transition-all">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand Logo & Tag */}
        <Link href="/" className="group flex items-center gap-3 transition-opacity hover:opacity-90">
          <div className="relative flex size-10 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-sky-500 shadow-md shadow-indigo-500/20 text-white font-black tracking-wider text-base">
            <span className="translate-y-[-0.5px]">S</span>
            <div className="absolute inset-0 rounded-xl bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-foreground">
                Skyreon
              </span>
              <span className="inline-flex items-center rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 ring-1 ring-inset ring-indigo-700/10">
                Enterprise
              </span>
            </div>
            <span className="text-xs text-muted-foreground font-medium">
              Data Migration &amp; Sync Engine
            </span>
          </div>
        </Link>

        {/* Right side stats/status badge */}
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 rounded-full border border-border/60 bg-muted/40 px-3 py-1 text-xs text-muted-foreground shadow-xs">
            <span className="relative flex size-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
            </span>
            <span className="font-medium text-foreground">Engine Ready</span>
            <span className="text-border">|</span>
            <span>v2.4 OData &amp; SQL</span>
          </div>

          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="hidden md:inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-secondary-foreground">
              <Layers className="size-3 text-indigo-500" />
              Dynamic Schema
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
