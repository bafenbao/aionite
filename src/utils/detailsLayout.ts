export type DetailsLayoutMode = "wide" | "compact" | "stacked" | "micro";

export function getDetailsLayoutMode(width: number): DetailsLayoutMode {
  if (width >= 1280) return "wide";
  if (width >= 840) return "compact";
  if (width >= 640) return "stacked";
  return "micro";
}
