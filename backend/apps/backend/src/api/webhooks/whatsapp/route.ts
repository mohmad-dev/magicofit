import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import type { IOrderModuleService } from "@medusajs/framework/types";
import {
  buildOrderConfirmationUrl,
  getOrderShippingAmount,
  isBeniSuefFreeDeliveryOrder,
  isStorePickupOrder,
} from "../../../utils/order-confirmation";
import {
  metaCloudSendText,
  normalizeEgyptWhatsAppNumber,
  sendOwnerOrderStatusWhatsApp,
} from "../../../subscribers/whatsapp";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (mode === "subscribe" && expectedToken && token === expectedToken) {
    return res.status(200).send(String(challenge || ""));
  }

  return res.status(403).send("Forbidden");
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body || {}) as any;

  try {
    const entries = Array.isArray(body?.entry) ? body.entry : [];
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
        for (const msg of messages) {
          const actionId: string | undefined =
            msg?.interactive?.button_reply?.id || msg?.button?.payload;
          if (!actionId) continue;

          const match = String(actionId).match(/^(confirm|cancel):(.+)$/);
          if (!match) continue;

          const action = match[1] as "confirm" | "cancel";
          const orderId = match[2].trim();
          const senderPhone = normalizeEgyptWhatsAppNumber(String(msg?.from || ""));

          const query = req.scope.resolve("query") as any;
          const result = await query.graph({
            entity: "order",
            fields: [
              "id",
              "display_id",
              "metadata",
              "shipping_total",
              "shipping_address.first_name",
              "shipping_address.last_name",
              "shipping_address.phone",
              "shipping_address.city",
              "shipping_address.address_1",
              "shipping_methods.name",
              "shipping_methods.amount",
            ],
            filters: { id: orderId },
          });

          const order = result?.data?.[0];
          if (!order) continue;

          const orderPhone = normalizeEgyptWhatsAppNumber(
            String(order?.shipping_address?.phone || "")
          );
          if (!senderPhone || !orderPhone || senderPhone !== orderPhone) {
            console.warn(`Ignoring WhatsApp button from unverified sender for order ${orderId}`);
            continue;
          }

          const pickup = isStorePickupOrder(order);
          const beniSuefFree = isBeniSuefFreeDeliveryOrder(order);
          const shippingAmount = getOrderShippingAmount(order);
          const confirmationStatus = action === "confirm" ? "confirmed" : "cancelled";
          const confirmedAt = new Date().toISOString();
          const paymentMethod = pickup
            ? "store_pickup"
            : beniSuefFree || shippingAmount === 0
            ? "free_delivery"
            : "whatsapp_confirmed";

          const currentMetadata = (order.metadata || {}) as Record<string, unknown>;
          const orderService = req.scope.resolve(Modules.ORDER) as IOrderModuleService;
          await orderService.updateOrders(orderId, {
            metadata: {
              ...currentMetadata,
              confirmation_status: confirmationStatus,
              confirmation_source: "whatsapp_cloud_button",
              shipping_deposit_amount: shippingAmount,
              shipping_payment_method: paymentMethod,
              confirmed_at: confirmedAt,
            },
          });

          if (phoneNumberId && accessToken && senderPhone) {
            const confirmUrl = buildOrderConfirmationUrl(orderId, "ar");
            const replyText =
              action === "cancel"
                ? `تم تسجيل إلغاء طلبك #${order.display_id || orderId} وإشعار إدارة المتجر.`
                : pickup
                ? `✅ تم تأكيد طلب الاستلام من فرع بني سويف رقم #${order.display_id || orderId} (مجاناً — 0 ج.م.). سنتواصل معك فور تجهيز الطلب.`
                : beniSuefFree || shippingAmount === 0
                ? `✅ تم تأكيد طلبك #${order.display_id || orderId} للتوصيل والمعاينة المجانية داخل بني سويف (0 ج.م.). سنتواصل معك لترتيب التسليم.`
                : `✅ تم استلام تأكيدك المبدئي للطلب #${order.display_id || orderId}.\nلرفع صورة إيصال تحويل مصاريف الشحن (${shippingAmount} ج.م.) عبر إنستا باي أو فودافون كاش استخدم الرابط التالي:\n${confirmUrl}`;

            await metaCloudSendText({
              phoneNumberId,
              accessToken,
              to: senderPhone,
              text: replyText,
            }).catch((err) => {
              console.error("Failed sending WhatsApp Cloud confirmation reply:", err);
            });
          }

          await sendOwnerOrderStatusWhatsApp({
            type: action === "confirm" ? "owner_order_confirmed" : "owner_order_cancelled",
            order,
            shippingAmount,
            paymentMethod,
            note: "تم التحديث عبر أزرار واتساب التفاعلية",
            isPickup: pickup,
          }).catch((err) => {
            console.error("Failed sending owner notification from webhook:", err);
          });
        }
      }
    }
  } catch (error) {
    console.error("WhatsApp webhook handling error:", error);
  }

  return res.status(200).json({ received: true });
}
