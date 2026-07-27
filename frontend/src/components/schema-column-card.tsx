"use client";

import { Trash2 } from "lucide-react";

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
  CardDescription,
  CardHeader,
  CardTitle,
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

function ToggleField({
  id,
  label,
  help,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <FieldLabel htmlFor={id} label={label} help={help} className="flex-1" />
    </div>
  );
}

export function SchemaColumnCard({
  column,
  index,
  sourceColumns = [],
  sampleValue,
  onChange,
  onRemove,
}: SchemaColumnCardProps) {
  const update = (patch: Partial<SchemaColumn>) => onChange(index, patch);
  const sourceLetter = column.source_letter?.trim().toUpperCase() || null;

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="text-base">{column.target || "New column"}</CardTitle>
            <CardDescription>
              {column.source ? (
                <>Source: {sourceLetter ? `${sourceLetter} → ` : ""}{column.source}</>
              ) : sourceLetter ? (
                <>Source letter: {sourceLetter} (not matched to a column yet)</>
              ) : (
                <>No source column</>
              )}
              {column.default ? (
                <span className="ml-2">
                  · Default: <Badge variant="secondary">{column.default}</Badge>
                </span>
              ) : null}
              {sampleValue !== undefined && sampleValue !== null && (
                <span className="ml-2">
                  · Sample: <Badge variant="secondary">{String(sampleValue)}</Badge>
                </span>
              )}
            </CardDescription>
          </div>
          {onRemove && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onRemove(index)}
              aria-label="Remove column"
            >
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2">
          <FieldLabel label="Source column" help={SCHEMA_FIELD_HELP.source} />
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
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select source column" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">(none)</SelectItem>
                {sourceColumns.map((name, sourceIndex) => (
                  <SelectItem key={name} value={name}>
                    {formatSourceOption(name, sourceIndex)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input value={column.source ?? ""} readOnly disabled placeholder="(none)" />
          )}
        </div>
        <div className="space-y-2">
          <FieldLabel label="Target column name" help={SCHEMA_FIELD_HELP.target} />
          <Input
            value={column.target}
            onChange={(e) => update({ target: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <FieldLabel label="Data type" help={SCHEMA_FIELD_HELP.type} />
          <Select
            value={column.type}
            onValueChange={(value) => update({ type: value as DataType })}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DATA_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <ToggleField
          id={`required-${index}`}
          label="Required"
          help={SCHEMA_FIELD_HELP.required}
          checked={column.required}
          onCheckedChange={(checked) => update({ required: checked })}
        />
        <ToggleField
          id={`unique-${index}`}
          label="Unique"
          help={SCHEMA_FIELD_HELP.unique}
          checked={column.unique}
          onCheckedChange={(checked) => update({ unique: checked })}
        />
        <ToggleField
          id={`pk-${index}`}
          label="Primary key (auto-increment)"
          help={SCHEMA_FIELD_HELP.is_pk}
          checked={column.is_pk}
          onCheckedChange={(checked) =>
            update({ is_pk: checked, source: checked ? null : column.source })
          }
        />

        {column.is_pk && (
          <>
            <div className="space-y-2">
              <FieldLabel label="PK seed" help={SCHEMA_FIELD_HELP.seed} />
              <Input
                type="number"
                value={column.seed}
                onChange={(e) => update({ seed: Number(e.target.value) || 1 })}
              />
            </div>
            <div className="space-y-2">
              <FieldLabel label="PK step" help={SCHEMA_FIELD_HELP.step} />
              <Input
                type="number"
                value={column.step}
                onChange={(e) => update({ step: Number(e.target.value) || 1 })}
              />
            </div>
          </>
        )}

        <div className="space-y-2">
          <FieldLabel label="Default value" help={SCHEMA_FIELD_HELP.default} />
          <Input
            placeholder="Optional"
            value={column.default ?? ""}
            onChange={(e) => update({ default: e.target.value || null })}
          />
        </div>
        <div className="space-y-2">
          <FieldLabel label="Value mapping" help={SCHEMA_FIELD_HELP.value_map} />
          <Input
            placeholder="e.g. 1=true;0=false"
            value={column.value_map ?? ""}
            onChange={(e) => update({ value_map: e.target.value || null })}
          />
        </div>

        {isStringLikeType(column.type) && (
          <div className="space-y-2">
            <FieldLabel label="Max length" help={SCHEMA_FIELD_HELP.max_length} />
            <Input
              type="number"
              placeholder="e.g. 100"
              value={column.max_length ?? ""}
              onChange={(e) =>
                update({
                  max_length: e.target.value ? Number(e.target.value) : null,
                })
              }
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
