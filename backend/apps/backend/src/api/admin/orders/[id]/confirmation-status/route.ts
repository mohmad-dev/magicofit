import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import type { IOrderModuleService } from "@medusajs/framework/types";

const ALLOWED_STATUSES = new Set(["confirmed", "pending", "cancelled"]);

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const orderId = req.params.id;
  if (!orderId) {
    return res.status(400).json({ message: "Order ID is required." });
  }

  const body = (req.body || {}) as {
    status?: string;
    note?: string;
  };

  if (!body.status || !ALLOWED_STATUSES.has(body.status)) {
    return res.status(400).json({
      message: "Status must be one of: confirmed, pending, cancelled.",
    });
  }

  try {
    const query = req.scope.resolve("query") as any;
    const result = await query.graph({
      entity: "order",
      fields: ["id", "metadata"],
      filters: { id: orderId },
    });

    const existing = result?.data?.[0];
    if (!existing) {
      return res.status(404).json({ message: "Order not found." });
    }

    const currentMetadata = (existing.metadata || {}) as Record<string, unknown>;
    const now = new Date().toISOString();
    const nextMetadata: Record<string, unknown> = {
      ...currentMetadata,
      confirmation_status: body.status,
      ...(body.note !== undefined ? { admin_confirmation_note: body.note } : {}),
      ...(body.status === "confirmed" ? { confirmed_at: currentMetadata.confirmed_at || now } : {}),
      confirmation_updated_at: now,
    };

    const orderService = req.scope.resolve(Modules.ORDER) as IOrderModuleService;
    await orderService.updateOrders(orderId, {
      metadata: nextMetadata,
    });

    return res.status(200).json({
      success: true,
      metadata: nextMetadata,
    });
  } catch (error) {
    console.error("Failed to update admin order confirmation status:", error);
    return res.status(500).json({ message: "Failed to update confirmation status." });
  }
}
