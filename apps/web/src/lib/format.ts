import type { InvoiceFields } from "@docs-organizer/shared";

export function formatMoney(fields: InvoiceFields, language: string): string {
  if (fields.total == null) return "—";
  const currency = fields.currency ?? "EUR";
  try {
    return new Intl.NumberFormat(language === "pt" ? "pt-PT" : "en-GB", {
      style: "currency",
      currency,
    }).format(fields.total);
  } catch {
    return `${currency} ${fields.total.toFixed(2)}`;
  }
}
