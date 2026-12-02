export type TopNavDensity = "full" | "compact";

export function getTopNavDensity(width: number): TopNavDensity {
  return width < 1600 ? "compact" : "full";
}
