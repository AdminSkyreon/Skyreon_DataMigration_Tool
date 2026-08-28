import Link from "next/link";
import { ArrowLeft, LayoutDashboard } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface BackToDashboardProps {
  className?: string;
}

export function BackToDashboard({ className }: BackToDashboardProps) {
  return (
    <Link
      href="/"
      className={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        "h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground font-medium gap-1.5",
        className
      )}
    >
      <ArrowLeft className="size-3.5" />
      Back to Pipeline Dashboard
    </Link>
  );
}
