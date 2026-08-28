"use client";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FieldLabelProps {
  htmlFor?: string;
  label: string;
  help?: string;
  className?: string;
  required?: boolean;
}

export function FieldLabel({ htmlFor, label, help, className, required }: FieldLabelProps) {
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Label
        htmlFor={htmlFor}
        title={help}
        className="text-xs font-semibold text-foreground/90 flex items-center gap-1 cursor-default"
      >
        {label}
        {required && <span className="text-destructive font-bold text-xs">*</span>}
      </Label>
    </div>
  );
}
