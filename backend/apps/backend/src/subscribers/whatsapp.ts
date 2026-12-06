import { getWhatsAppTemplate } from "./whatsapp-templates";
import {
  getOrderShippingAmount,
  isBeniSuefFreeDeliveryOrder,
  isStorePickupOrder,
} from "../utils/order-confirmation";

export type WhatsAppProvider = "cloud" | "evolution";

export function isWhatsAppNotificationsEnabled() {
  return process.env.WHATSAPP_NOTIFICATIONS_ENABLED === "true";
}

export function getWhatsAppProvider(): WhatsAppProvider {
  return (process.env.WHATSAPP_PROVIDER || "evolution").toLowerCase() === "cloud"
    ? "cloud"
    : "evolution";
}

export function normalizeEgyptWhatsAppNumber(input: string) {
  const digits = (input || "").replace(/\D/g, "");
  if (!digits) return null;

  if (digits.startsWith("0020")) {
    return digits.slice(2);
  }

  if (digits.startsWith("20")) {
    return digits;
  }

  if (digits.startsWith("0")) {
    return `20${digits.slice(1)}`;
  }

  if (digits.startsWith("1") && digits.length === 10) {
    return `20${digits}`;
  }

  return digits;
}

export async function evolutionSendText({
  baseUrl,
  apiKey,
  instance,
  number,
  text,
  timeoutMs = 15_000,
}: {
  baseUrl: string;
  apiKey: string;
  instance: string;
  number: string;
  text: string;
  timeoutMs?: number;
}) {
  const url = `${baseUrl.replace(/\/$/, "")}/message/sendText/${encodeURIComponent(instance)}`;

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        apikey: apiKey,
      },
      body: JSON.stringify({
        number,
        text,
        linkPreview: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Evolution API sendText failed: ${res.status} ${res.statusText} ${body}`);
    }

    return await res.json().catch(() => ({}));
  } finally {
    clearTimeout(t);
  }
}

export async function metaCloudSendRequest({
  phoneNumberId,
  accessToken,
  payload,
  timeoutMs = 15_000,
}: {
  phoneNumberId: string;
  accessToken: string;
  payload: Record<string, unknown>;
  timeoutMs?: number;
}) {
  const apiVersion = process.env.WHATSAPP_API_VERSION || "v21.0";
  const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Meta Cloud API request failed: ${res.status} ${res.statusText} ${body}`);
    }

    return await res.json().catch(() => ({}));
  } finally {
    clearTimeout(t);
  }
}

export async function metaCloudSendText({
  phoneNumberId,
  accessToken,
  to,
  text,
  timeoutMs = 15_000,
}: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  text: string;
  timeoutMs?: number;
}) {
  return metaCloudSendRequest({
    phoneNumberId,
    accessToken,
    timeoutMs,
    payload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: {
        preview_url: false,
        body: text,
      },
    },
  });
}

export async function metaCloudSendInteractiveButtons({
  phoneNumberId,
  accessToken,
  to,
  bodyText,
  buttons,
  timeoutMs = 15_000,
}: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  bodyText: string;
  buttons: Array<{ id: string; title: string }>;
  timeoutMs?: number;
}) {
  return metaCloudSendRequest({
    phoneNumberId,
    accessToken,
    timeoutMs,
    payload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text: bodyText,
        },
        action: {
          buttons: buttons.slice(0, 3).map((b) => ({
            type: "reply",
            reply: {
              id: b.id,
              title: b.title.slice(0, 20),
            },
          })),
        },
      },
    },
  });
}

export async function metaCloudSendTemplate({
  phoneNumberId,
  accessToken,
  to,
  templateName,
  languageCode = "ar",
  bodyParameters,
  urlButtonParam,
  timeoutMs = 15_000,
}: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  templateName: string;
  languageCode?: string;
  bodyParameters: string[];
  urlButtonParam?: string;
  timeoutMs?: number;
}) {
  const components: any[] = [];
  if (bodyParameters.length > 0) {
    components.push({
      type: "body",
      parameters: bodyParameters.map((text) => ({ type: "text", text })),
    });
  }
  if (urlButtonParam) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: urlButtonParam }],
    });
  }

  return metaCloudSendRequest({
    phoneNumberId,
    accessToken,
    timeoutMs,
    payload: {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        ...(components.length > 0 ? { components } : {}),
      },
    },
  });
}

export async function sendOrderCreatedWhatsApp({
  order,
  confirmUrl,
}: {
  order: any;
  confirmUrl?: string;
}) {
  const provider = getWhatsAppProvider();
  const phoneRaw = order?.shipping_address?.phone;
  const number = phoneRaw ? normalizeEgyptWhatsAppNumber(phoneRaw) : null;

  if (!number) {
    console.warn(`WhatsApp notifications skipped: missing/invalid phone for order ${order?.id || ""}`);
    return;
  }

  const text = getWhatsAppTemplate("order_created", { order, confirmUrl });
  if (!text) return;

  if (provider === "cloud") {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!phoneNumberId || !accessToken) {
      console.warn(
        "WhatsApp Cloud API notifications skipped: missing WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN"
      );
      return;
    }

    const templateName = process.env.WHATSAPP_ORDER_TEMPLATE_NAME?.trim();
    const templateLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "ar";

    try {
      if (templateName) {
        const customerName =
          `${order?.shipping_address?.first_name || ""} ${
            order?.shipping_address?.last_name && order?.shipping_address?.last_name !== "."
              ? order.shipping_address.last_name
              : ""
          }`.trim() || "عميلنا العزيز";
        const displayId = String(order?.display_id ?? order?.id ?? "");
        const total = `${Number(order?.total || 0).toFixed(0)} ج.م.`;
        const pickup = isStorePickupOrder(order);
        const beniSuefFree = isBeniSuefFreeDeliveryOrder(order);
        const shippingAmount = getOrderShippingAmount(order);
        const shippingSummary = pickup
          ? "استلام من فرع بني سويف (مجاناً - 0 ج.م.)"
          : beniSuefFree
          ? "توصيل ومعاينة مجانية داخل بني سويف (0 ج.م.)"
          : shippingAmount > 0
          ? `${shippingAmount} ج.م.`
          : "مجاناً (0 ج.م.)";
        const tokenSuffix = confirmUrl ? confirmUrl.split("/orders/confirm/")[1] : undefined;

        await metaCloudSendTemplate({
          phoneNumberId,
          accessToken,
          to: number,
          templateName,
          languageCode: templateLang,
          bodyParameters: [customerName, `#${displayId}`, total, shippingSummary],
          urlButtonParam: tokenSuffix,
        });
        return;
      }

      // Without an approved template outside 24h window, interactive buttons still work inside open customer windows; fallback cleanly to text
      try {
        await metaCloudSendInteractiveButtons({
          phoneNumberId,
          accessToken,
          to: number,
          bodyText: text,
          buttons: [
            { id: `confirm:${order.id}`, title: "تأكيد الأوردر" },
            { id: `cancel:${order.id}`, title: "إلغاء الأوردر" },
          ],
        });
      } catch (interactiveErr) {
        console.warn("Interactive button send failed, falling back to plain text:", interactiveErr);
        await metaCloudSendText({
          phoneNumberId,
          accessToken,
          to: number,
          text,
        });
      }
      return;
    } catch (error) {
      console.error(`Failed to send order_created Meta Cloud WhatsApp for order ${order?.id || ""}:`, error);
      throw error;
    }
  }

  const baseUrl = process.env.EVOLUTION_API_BASE_URL;
  const apiKey = process.env.EVOLUTION_API_KEY;
  const instance = process.env.WHATSAPP_INSTANCE;

  if (!baseUrl || !apiKey || !instance) {
    console.warn("WhatsApp notifications skipped: missing EVOLUTION_API_BASE_URL / EVOLUTION_API_KEY / WHATSAPP_INSTANCE");
    return;
  }

  try {
    await evolutionSendText({
      baseUrl,
      apiKey,
      instance,
      number,
      text,
    });
  } catch (error) {
    console.error(`Failed to send order_created WhatsApp message for order ${order?.id || ""}:`, error);
    throw error;
  }
}

export async function sendOwnerOrderStatusWhatsApp({
  type,
  order,
  shippingAmount,
  paymentMethod,
  transferReference,
  receiptUrl,
  note,
  isPickup,
}: {
  type: "owner_order_confirmed" | "owner_order_cancelled";
  order: any;
  shippingAmount?: number;
  paymentMethod?: string;
  transferReference?: string;
  receiptUrl?: string;
  note?: string;
  isPickup?: boolean;
}) {
  const provider = getWhatsAppProvider();
  const ownerRaw = process.env.STORE_OWNER_WHATSAPP || "201009784410";
  const ownerNumber = normalizeEgyptWhatsAppNumber(ownerRaw);

  if (!ownerNumber) {
    console.warn("Owner WhatsApp notification skipped: missing STORE_OWNER_WHATSAPP");
    return;
  }

  const customerPhoneNormalized = order?.shipping_address?.phone
    ? normalizeEgyptWhatsAppNumber(order.shipping_address.phone)
    : null;

  const text = getWhatsAppTemplate(type, {
    order,
    customerPhoneNormalized,
    shippingAmount,
    paymentMethod,
    transferReference,
    receiptUrl,
    note,
    isPickup,
  });

  if (!text) return;

  if (provider === "cloud") {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!phoneNumberId || !accessToken) {
      console.warn("Owner Meta Cloud WhatsApp alert skipped: missing WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN");
      return;
    }

    try {
      await metaCloudSendText({
        phoneNumberId,
        accessToken,
        to: ownerNumber,
        text,
      });
    } catch (error) {
      console.error(`Failed to send owner Meta Cloud WhatsApp alert for order ${order?.id || ""}:`, error);
    }
    return;
  }

  const baseUrl = process.env.EVOLUTION_API_BASE_URL;
  const apiKey = process.env.EVOLUTION_API_KEY;
  const instance = process.env.WHATSAPP_INSTANCE;

  if (!baseUrl || !apiKey || !instance) {
    console.warn("Owner WhatsApp notification skipped: missing Evolution API config");
    return;
  }

  try {
    await evolutionSendText({
      baseUrl,
      apiKey,
      instance,
      number: ownerNumber,
      text,
    });
  } catch (error) {
    console.error(`Failed to send owner WhatsApp alert for order ${order?.id || ""}:`, error);
  }
}
