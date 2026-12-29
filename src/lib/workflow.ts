// Invoice lifecycle helpers: Pending -> Confirmed -> Packed -> Delivered
// (or -> Cancelled). The server owns every transition (role checks + the
// one-time stock deduction live in SalesOrderViewSet.transition); this file
// only calls it and refreshes the collections a transition touches.
import { apiFetch, ApiError } from "./api";
import { rehydrate } from "./store";
import type { OrderStage, SalesOrder } from "./types";

export const STAGES: OrderStage[] = ["Pending", "Confirmed", "Packed", "Delivered", "Cancelled"];

/** What each stage is called on screen ("Packed" = Warehouse's Packing Completed). */
export const STAGE_LABEL: Record<OrderStage, string> = {
  Pending: "Pending",
  Confirmed: "Confirmed",
  Packed: "Packing Completed",
  Delivered: "Delivered",
  Cancelled: "Cancelled",
};

/** Legacy rows with no stage, and the old "Confirmed = delivered" meaning,
 *  were migrated server-side; anything unknown is treated as Pending. */
export function stageOf(r: Partial<SalesOrder> | undefined): OrderStage {
  const s = r?.stage as OrderStage | undefined;
  return s && STAGES.includes(s) ? s : "Pending";
}

export function stageTone(stage: OrderStage): "warning" | "info" | "success" | "danger" | "neutral" {
  switch (stage) {
    case "Pending":
      return "warning";
    case "Confirmed":
      return "info";
    case "Packed":
      return "info";
    case "Delivered":
      return "success";
    case "Cancelled":
      return "danger";
    default:
      return "neutral";
  }
}

/** Orders that count as sales (cancelled ones never do). */
export const isLiveOrder = (r: Partial<SalesOrder>) => stageOf(r) !== "Cancelled";

export async function transitionOrder(
  id: string,
  to: Exclude<OrderStage, "Pending">,
  extra: { signature?: number | null; payment?: string } = {},
): Promise<SalesOrder> {
  const res = await apiFetch<SalesOrder>(`/sales/${encodeURIComponent(id)}/transition/`, {
    method: "POST",
    body: { to, ...extra },
  });
  // Confirm/Cancel move stock, dealer balances, ledger and cashback.
  for (const key of ["sales", "products", "shops", "dealers", "ledger", "cashbackTxns"]) void rehydrate(key);
  return res;
}

export function errorText(err: unknown, fallback = "Something went wrong"): string {
  if (err instanceof ApiError) {
    const d = err.data;
    if (d && typeof d.detail === "string") return d.detail;
    if (d && typeof d === "object") {
      const parts = Object.values(d).map((v) => (Array.isArray(v) ? v.join(" ") : String(v)));
      if (parts.length) return parts.join(" ");
    }
    return err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

/** {sku: pieces} reserved by Pending orders (not yet deducted from stock). */
export async function fetchReservations(): Promise<Record<string, number>> {
  try {
    return (await apiFetch<Record<string, number>>("/sales/reservations/")) || {};
  } catch {
    return {};
  }
}
