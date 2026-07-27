import Link from "next/link";
import { LayoutDashboard } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface BackToDashboardProps {
  className?: string;
}

export function BackToDashboard({ className }: BackToDashboardProps) {
  return (
    <Link href="/" className={cn(buttonVariants({ variant: "outline" }), className)}>
      <LayoutDashboard className="size-4" />
      Back to Dashboard
    </Link>
  );
}
