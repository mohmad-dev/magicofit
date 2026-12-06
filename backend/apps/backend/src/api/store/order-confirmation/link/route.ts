import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { createOrderConfirmationToken } from "../../../../utils/order-confirmation";
import { normalizeEgyptWhatsAppNumber } from "../../../../subscribers/whatsapp";

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body || {}) as {
    order_id?: string;
    phone?: string;
  };

  const orderId = String(body.order_id || "").trim();
  const phone = normalizeEgyptWhatsAppNumber(String(body.phone || ""));

  if (!orderId || !phone) {
    return res.status(400).json({ message: "order_id and phone are required." });
  }

  try {
    const query = req.scope.resolve("query") as any;
    const result = await query.graph({
      entity: "order",
      fields: ["id", "shipping_address.phone"],
      filters: { id: orderId },
    });

    const order = result?.data?.[0];
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const orderPhone = normalizeEgyptWhatsAppNumber(String(order?.shipping_address?.phone || ""));
    if (!orderPhone || orderPhone !== phone) {
      return res.status(403).json({ message: "Phone number does not match order." });
    }

    const token = createOrderConfirmationToken(orderId);
    return res.status(200).json({
      token,
      confirm_path: `/orders/confirm/${encodeURIComponent(token)}`,
    });
  } catch (error) {
    console.error("Failed generating order confirmation link:", error);
    return res.status(500).json({ message: "Failed to generate confirmation link." });
  }
}
