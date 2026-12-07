import {
  getOrderShippingAmount,
  isBeniSuefFreeDeliveryOrder,
  isStorePickupOrder,
} from "../utils/order-confirmation";

export interface WhatsAppTemplate {
  type: "order_created" | "owner_order_confirmed" | "owner_order_cancelled";
  getText: (data: any) => string;
}

export const whatsappTemplates: Record<string, WhatsAppTemplate> = {
  order_created: {
    type: "order_created",
    getText: (data) => {
      const { order, confirmUrl } = data;
      const fullName = `${order?.shipping_address?.first_name || ""} ${
        order?.shipping_address?.last_name && order?.shipping_address?.last_name !== "."
          ? order.shipping_address.last_name
          : ""
      }`.trim();
      const name = fullName || order?.customer?.first_name || "عميلنا العزيز";
      const displayId = order?.display_id ?? order?.id;

      const itemsText = Array.isArray(order?.items)
        ? order.items
            .slice(0, 6)
            .map((it: any) => {
              const title = it?.title || "منتج";
              const meta = (it?.metadata || {}) as Record<string, any>;
              const metaParts = [
                meta.selected_color,
                meta.selected_size,
                ...Object.entries(meta)
                  .filter(([k, v]) => k !== "selected_color" && k !== "selected_size" && typeof v === "string" && v)
                  .map(([, v]) => v),
              ].filter(Boolean);
              const variantSuffix =
                metaParts.length > 0
                  ? ` (${metaParts.join(" / ")})`
                  : it?.variant_title && !/default/i.test(String(it.variant_title))
                  ? ` (${it.variant_title})`
                  : "";
              const qty = Number(it?.quantity ?? it?.detail?.quantity ?? 1) || 1;
              return `- ${title}${variantSuffix} × ${qty}`;
            })
            .join("\n")
        : "";

      const computedItemsTotal = Array.isArray(order?.items)
        ? order.items.reduce((sum: number, it: any) => {
            const qty = Number(it?.quantity ?? it?.detail?.quantity ?? 1) || 1;
            const unitPrice = Number(it?.unit_price ?? 0) || 0;
            return sum + unitPrice * qty;
          }, 0)
        : 0;
      const shippingAmount = getOrderShippingAmount(order);
      const rawTotal = Number(order?.total || 0);
      const summaryTotal = Number(order?.summary?.current_order_total || 0);
      const totalNum =
        rawTotal > 0
          ? rawTotal
          : summaryTotal > 0
          ? summaryTotal
          : computedItemsTotal + shippingAmount;
      const total = Number.isNaN(totalNum) ? "0" : totalNum.toFixed(0);
      const currency =
        (order?.currency_code || "EGP").toUpperCase() === "EGP"
          ? "ج.م."
          : order?.currency_code || "EGP";
      const pickup = isStorePickupOrder(order);
      const beniSuefFree = isBeniSuefFreeDeliveryOrder(order);
      const city = order?.shipping_address?.city || "";

      const shippingBlock = pickup
        ? `🏪 *طريقة الاستلام:* الاستلام من فرع بني سويف (مجاناً — 0 ج.م.)\n📍 العنوان: بني سويف، بجوار قاعة القصر\n\n👇 *لتأكيد حجز طلبك بالفرع أو إلغائه اضغط هنا:*\n${confirmUrl || ""}`
        : beniSuefFree
        ? `🚚 *التوصيل والمعاينة داخل بني سويف:* مجاناً بالكامل (0 ج.م. — بدون تحويل مصاريف شحن مسبقاً)\n\n👇 *لتأكيد الأوردر وبدء التوصيل أو إلغائه اضغط هنا:*\n${confirmUrl || ""}`
        : shippingAmount > 0
        ? `🚚 *مصاريف الشحن (${city || "المحافظة"}):* ${shippingAmount} ج.م.\n\n*لتأكيد الأوردر وبدء تجهيزه، برجاء تحويل مصاريف الشحن (${shippingAmount} ج.م.) مسبقاً على أحد الأرقام التالية:*\n\nانستا باي 💵\n01148161968\nمحمد حامد محمد ابوالخير\n\nفودافون كاش:\n01009784410\n\n👇 *اضغط هنا لاختيار [تأكيد الأوردر وإرسال إيصال الشحن] أو [إلغاء الأوردر]:*\n${confirmUrl || ""}`
        : `🚚 *الشحن:* مجاني (0 ج.م.)\n\n👇 *لتأكيد الأوردر أو إلغائه اضغط هنا:*\n${confirmUrl || ""}`;

      return `*تأكيد الطلب* ⏳

أهلاً يا ${name}،

شكراً لطلبك من الماجيكو للرياضة 🩵

رقم الطلب: #${displayId}

📦 المنتجات:
${itemsText || "- تفاصيل الطلب غير متاحة"}

💰 إجمالي الطلب: ${total} ${currency}

${shippingBlock}

⏱️ التوصيل من يوم إلى 4 أيام عمل
📞 واتساب خدمة العملاء: 01009784410`;
    },
  },

  owner_order_confirmed: {
    type: "owner_order_confirmed",
    getText: (data) => {
      const {
        order,
        customerPhoneNormalized,
        shippingAmount,
        paymentMethod,
        transferReference,
        receiptUrl,
        note,
        isPickup,
      } = data;

      const displayId = order?.display_id ?? order?.id;
      const fullName =
        `${order?.shipping_address?.first_name || ""} ${
          order?.shipping_address?.last_name && order?.shipping_address?.last_name !== "."
            ? order.shipping_address.last_name
            : ""
        }`.trim() || "عميل";
      const city = order?.shipping_address?.city || "-";
      const beniSuefFree = isBeniSuefFreeDeliveryOrder(order);
      const methodLabel =
        paymentMethod === "instapay"
          ? "إنستا باي"
          : paymentMethod === "vodafone_cash"
          ? "فودافون كاش"
          : isPickup
          ? "استلام من فرع بني سويف"
          : beniSuefFree || paymentMethod === "free_delivery" || !shippingAmount
          ? "توصيل ومعاينة مجانية (بني سويف)"
          : "تحويل شحن";

      const lines = [
        `✅ *تم تأكيد الطلب #${displayId} من العميل*`,
        ``,
        `👤 العميل: ${fullName}`,
        `📍 المحافظة/الاستلام: ${isPickup ? "الاستلام من فرع بني سويف" : city}`,
        `💳 طريقة التأكيد: ${methodLabel}`,
      ];

      if (!isPickup && shippingAmount > 0) {
        lines.push(`🚚 مصاريف الشحن المطلوبة: ${shippingAmount} ج.م.`);
      }
      if (transferReference) {
        lines.push(`🔢 رقم العملية / المرجع: ${transferReference}`);
      }
      if (receiptUrl) {
        lines.push(`🖼️ صورة الإيصال: ${receiptUrl}`);
      }
      if (note) {
        lines.push(`📝 ملاحظة العميل: ${note}`);
      }
      if (customerPhoneNormalized) {
        lines.push(``);
        lines.push(`📲 *تواصل مع العميل مباشرة على واتساب:*`);
        lines.push(`https://wa.me/${customerPhoneNormalized}`);
      }

      return lines.join("\n");
    },
  },

  owner_order_cancelled: {
    type: "owner_order_cancelled",
    getText: (data) => {
      const { order, customerPhoneNormalized, note } = data;
      const displayId = order?.display_id ?? order?.id;
      const fullName =
        `${order?.shipping_address?.first_name || ""} ${
          order?.shipping_address?.last_name && order?.shipping_address?.last_name !== "."
            ? order.shipping_address.last_name
            : ""
        }`.trim() || "عميل";

      const lines = [
        `❌ *العميل طلب إلغاء الأوردر #${displayId}*`,
        ``,
        `👤 العميل: ${fullName}`,
      ];
      if (note) {
        lines.push(`📝 السبب/الملاحظة: ${note}`);
      }
      if (customerPhoneNormalized) {
        lines.push(`📲 واتساب العميل: https://wa.me/${customerPhoneNormalized}`);
      }
      return lines.join("\n");
    },
  },
};

export function getWhatsAppTemplate(type: string, data: any): string | null {
  const template = whatsappTemplates[type];
  if (!template) {
    console.warn(`WhatsApp template not found for type: ${type}`);
    return null;
  }
  return template.getText(data);
}
