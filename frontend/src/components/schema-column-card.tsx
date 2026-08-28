"use client";

import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Hash,
  Key,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";

import { FieldLabel } from "@/components/field-label";
import type { DataType, SchemaColumn } from "@/lib/types";
import { DATA_TYPES, isStringLikeType } from "@/lib/types";
import { formatSourceOption, columnIndexToLetter } from "@/lib/column-mapping";
import { SCHEMA_FIELD_HELP } from "@/lib/schema-field-help";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface SchemaColumnCardProps {
  column: SchemaColumn;
  index: number;
  sourceColumns?: string[];
  sampleValue?: unknown;
  onChange: (index: number, patch: Partial<SchemaColumn>) => void;
  onRemove?: (index: number) => void;
}

export function SchemaColumnCard({
  column,
  index,
  sourceColumns = [],
  sampleValue,
  onChange,
  onRemove,
}: SchemaColumnCardProps) {
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(column.is_pk || column.default || column.value_map || column.max_length)
  );

  const update = (patch: Partial<SchemaColumn>) => onChange(index, patch);
  const sourceLetter = column.source_letter?.trim().toUpperCase() || null;
  const isMapped = Boolean(column.source);
  const isAutoMatched = isMapped && column.source?.toLowerCase().replace(/[\s_-]/g, "") === column.target?.toLowerCase().replace(/[\s_-]/g, "");

  return (
    <Card className={`group transition-all duration-200 border ${
      column.required && !isMapped && !column.default && !column.is_pk
        ? "border-amber-500/40 bg-amber-500/[0.02]"
        : isMapped
          ? "border-border hover:border-indigo-500/40 bg-card hover:shadow-xs"
          : "border-border/70 bg-card/60"
    }`}>
      <CardHeader className="p-3.5 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Header Field Info */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex size-6 items-center justify-center rounded-md bg-muted text-[11px] font-mono font-bold text-muted-foreground">
              #{index + 1}
            </span>
            <span className="font-mono font-bold text-sm text-foreground">
              {column.target || "Unnamed Field"}
            </span>

            {/* Badges */}
            <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0 uppercase bg-muted/40 text-muted-foreground border-border">
              {column.type}
            </Badge>

            {column.required && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-semibold bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20">
                Required
              </Badge>
            )}

            {column.unique && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20">
                Unique
              </Badge>
            )}

            {column.is_pk && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 flex items-center gap-0.5">
                <Key className="size-2.5" />
                Primary Key
              </Badge>
            )}

            {isAutoMatched && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 flex items-center gap-0.5">
                <Sparkles className="size-2.5" />
                Auto-Matched
              </Badge>
            )}
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
            >
              <SlidersHorizontal className="size-3" />
              {showAdvanced ? "Less" : "Advanced"}
              {showAdvanced ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </Button>

            {onRemove && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onRemove(index)}
                aria-label="Remove column"
                className="h-7 w-7 p-0 text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-3.5 pt-0 space-y-3">
        {/* Core Mapping Row */}
        <div className="grid gap-3 sm:grid-cols-12 items-center bg-muted/25 p-2.5 rounded-lg border border-border/50">
          {/* Source Column Picker */}
          <div className="sm:col-span-5 space-y-1">
            <FieldLabel label="Source Column" help={SCHEMA_FIELD_HELP.source} />
            {sourceColumns.length > 0 ? (
              <Select
                value={column.source ?? "__none__"}
                onValueChange={(value) => {
                  if (!value || value === "__none__") {
                    update({ source: null });
                    return;
                  }
                  const sourceIndex = sourceColumns.indexOf(value);
                  update({
                    source: value,
                    source_letter:
                      sourceIndex >= 0 ? columnIndexToLetter(sourceIndex) : column.source_letter,
                  });
                }}
              >
                <SelectTrigger className={`w-full h-8 text-xs ${isMapped ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                  <SelectValue placeholder="Select source column..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">(Not mapped / Use default)</SelectItem>
                  {sourceColumns.map((name, sourceIndex) => (
                    <SelectItem key={name} value={name} className="text-xs font-mono">
                      {formatSourceOption(name, sourceIndex)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input value={column.source ?? ""} readOnly disabled placeholder="(No source loaded)" className="h-8 text-xs font-mono" />
            )}
          </div>

          {/* Center Visual Arrow */}
          <div className="sm:col-span-2 flex flex-col items-center justify-center pt-3 text-muted-foreground/60">
            <div className="flex items-center gap-1 text-[11px] font-medium">
              <ArrowRight className="size-4 text-indigo-500 hidden sm:block" />
              <span className="sm:hidden text-xs">maps to</span>
            </div>
            {sampleValue !== undefined && sampleValue !== null && (
              <span className="text-[10px] text-muted-foreground truncate max-w-[120px] font-mono" title={String(sampleValue)}>
                Sample: {String(sampleValue)}
              </span>
            )}
          </div>

          {/* Target Column Name & Type */}
          <div className="sm:col-span-5 grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <FieldLabel label="Target Name" help={SCHEMA_FIELD_HELP.target} required={column.required} />
              <Input
                value={column.target}
                onChange={(e) => update({ target: e.target.value })}
                className="h-8 text-xs font-mono font-medium"
              />
            </div>

            <div className="space-y-1">
              <FieldLabel label="Data Type" help={SCHEMA_FIELD_HELP.type} />
              <Select
                value={column.type}
                onValueChange={(value) => update({ type: value as DataType })}
              >
                <SelectTrigger className="w-full h-8 text-xs font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATA_TYPES.map((type) => (
                    <SelectItem key={type} value={type} className="text-xs font-mono">
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Quick Checkbox Chips */}
        <div className="flex flex-wrap items-center gap-4 text-xs pt-0.5">
          <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground hover:text-foreground">
            <Checkbox
              id={`required-${index}`}
              checked={column.required}
              onCheckedChange={(checked) => update({ required: checked === true })}
            />
            <span className="text-[11px] font-medium">Required Field</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground hover:text-foreground">
            <Checkbox
              id={`unique-${index}`}
              checked={column.unique}
              onCheckedChange={(checked) => update({ unique: checked === true })}
            />
            <span className="text-[11px] font-medium">Unique Constraint</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground hover:text-foreground">
            <Checkbox
              id={`pk-${index}`}
              checked={column.is_pk}
              onCheckedChange={(checked) =>
                update({ is_pk: checked === true, source: checked === true ? null : column.source })
              }
            />
            <span className="text-[11px] font-medium">Primary Key (Auto-Inc)</span>
          </label>

          {column.default && (
            <span className="text-[11px] text-muted-foreground bg-muted/60 px-2 py-0.5 rounded">
              Default: <strong className="text-foreground">{column.default}</strong>
            </span>
          )}
        </div>

        {/* Advanced Settings Drawer */}
        {showAdvanced && (
          <div className="rounded-lg border border-border/80 bg-muted/10 p-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="space-y-1">
              <FieldLabel label="Default Value" help={SCHEMA_FIELD_HELP.default} />
              <Input
                placeholder="e.g. Active, 0, N/A"
                value={column.default ?? ""}
                onChange={(e) => update({ default: e.target.value || null })}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <FieldLabel label="Value Mapping Dict" help={SCHEMA_FIELD_HELP.value_map} />
              <Input
                placeholder="e.g. 1=true;0=false"
                value={column.value_map ?? ""}
                onChange={(e) => update({ value_map: e.target.value || null })}
                className="h-8 text-xs font-mono"
              />
            </div>

            {isStringLikeType(column.type) && (
              <div className="space-y-1">
                <FieldLabel label="Max Length" help={SCHEMA_FIELD_HELP.max_length} />
                <Input
                  type="number"
                  placeholder="e.g. 100"
                  value={column.max_length ?? ""}
                  onChange={(e) =>
                    update({
                      max_length: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="h-8 text-xs font-mono"
                />
              </div>
            )}

            {column.is_pk && (
              <>
                <div className="space-y-1">
                  <FieldLabel label="PK Seed" help={SCHEMA_FIELD_HELP.seed} />
                  <Input
                    type="number"
                    value={column.seed}
                    onChange={(e) => update({ seed: Number(e.target.value) || 1 })}
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <FieldLabel label="PK Step" help={SCHEMA_FIELD_HELP.step} />
                  <Input
                    type="number"
                    value={column.step}
                    onChange={(e) => update({ step: Number(e.target.value) || 1 })}
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
