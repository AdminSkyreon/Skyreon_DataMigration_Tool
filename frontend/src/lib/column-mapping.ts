import type { SchemaColumn } from "@/lib/types";
import { createDefaultColumn } from "@/lib/types";

export type MappingTemplateColumn = SchemaColumn & {
  /** Excel-style letter (A, B, D) saved when the template was created */
  sourceLetter?: string | null;
};

export interface ColumnMappingTemplate {
  version: 1;
  name?: string;
  columns: MappingTemplateColumn[];
}

/** Excel-style column letter: 0 → A, 3 → D, 26 → AA */
export function columnIndexToLetter(index: number): string {
  if (index < 0) return "";
  let n = index + 1;
  let label = "";
  while (n > 0) {
    n -= 1;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label;
}

export function columnLetterToIndex(letter: string): number {
  const normalized = letter.trim().toUpperCase();
  if (!/^[A-Z]+$/.test(normalized)) return -1;
  let index = 0;
  for (const char of normalized) {
    index = index * 26 + (char.charCodeAt(0) - 64);
  }
  return index - 1;
}

export function formatSourceOption(columnName: string, index: number): string {
  const letter = columnIndexToLetter(index);
  return `${letter} — ${columnName}`;
}

export function resolveSourceByLetter(
  letter: string | null | undefined,
  uploadColumns: string[],
): string | null {
  if (!letter) return null;
  const index = columnLetterToIndex(letter);
  if (index < 0 || index >= uploadColumns.length) return null;
  return uploadColumns[index] ?? null;
}

/**
 * Apply a saved mapping template to a new upload.
 * Resolves source column letters (A, B, G…) against the uploaded headers.
 */
export function applyMappingTemplate(
  template: ColumnMappingTemplate,
  uploadColumns: string[],
): SchemaColumn[] {
  const usedSources = new Set<string>();

  return template.columns.map((entry) => {
    const letter = (entry.sourceLetter ?? entry.source_letter ?? "").trim().toUpperCase() || null;
    let source: string | null = null;

    if (
      entry.source &&
      uploadColumns.includes(entry.source) &&
      !usedSources.has(entry.source)
    ) {
      source = entry.source;
    }

    if (!source && letter) {
      const byLetter = resolveSourceByLetter(letter, uploadColumns);
      if (byLetter && !usedSources.has(byLetter)) {
        source = byLetter;
      }
    }

    if (source) usedSources.add(source);

    const base = createDefaultColumn(source, entry.target);
    return {
      ...base,
      ...entry,
      source,
      source_letter: letter,
      target: entry.target,
    };
  });
}

export function templateFromParsedColumns(
  columns: SchemaColumn[],
  name?: string,
): ColumnMappingTemplate {
  return {
    version: 1,
    name,
    columns: columns.map((column) => ({
      ...column,
      sourceLetter: column.source_letter ?? null,
    })),
  };
}
