import Link from "next/link";

export function AppHeader() {
  return (
    <header className="border-b bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md text-sm font-bold">
            S
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">Skyreon</p>
            <p className="text-muted-foreground text-xs">Data Migration Tool</p>
          </div>
        </Link>
      </div>
    </header>
  );
}
