"use client";

import { Info } from "lucide-react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FieldLabelProps {
  htmlFor?: string;
  label: string;
  help: string;
  className?: string;
}

export function FieldLabel({ htmlFor, label, help, className }: FieldLabelProps) {
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      <span className="group relative inline-flex">
        <button
          type="button"
          tabIndex={0}
          aria-label={`Help: ${label}`}
          className="text-muted-foreground hover:text-foreground inline-flex size-4 items-center justify-center rounded-full transition-colors"
        >
          <Info className="size-3.5" />
        </button>
        <span
          role="tooltip"
          className="bg-popover text-popover-foreground pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-2 w-56 -translate-x-1/2 rounded-md border px-2.5 py-1.5 text-xs leading-snug shadow-md group-hover:visible group-focus-within:visible"
        >
          {help}
        </span>
      </span>
    </div>
  );
}
