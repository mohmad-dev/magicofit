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

// ---------------------------------------------------------------------------
// Evolution API Anti-Ban Guard (Queue + Jitter + Typing Delay + Verify + Cap)
// ---------------------------------------------------------------------------
const EVO_MIN_GAP_MS = Number(process.env.WHATSAPP_MIN_GAP_MS || 2_500);
const EVO_MAX_GAP_MS = Number(process.env.WHATSAPP_MAX_GAP_MS || 5_500);
const EVO_MIN_TYPING_MS = Number(process.env.WHATSAPP_MIN_TYPING_MS || 1_800);
const EVO_MAX_TYPING_MS = Number(process.env.WHATSAPP_MAX_TYPING_MS || 4_200);
const EVO_MAX_PER_HOUR = Number(process.env.WHATSAPP_MAX_PER_HOUR || 40);
const EVO_DEDUP_WINDOW_MS = 5 * 60 * 1_000;
const EVO_NUMBER_CACHE_TTL_MS = 24 * 60 * 60 * 1_000;

let evolutionSendQueue: Promise<unknown> = Promise.resolve();
let lastEvolutionSentAt = 0;
const hourlySentTimestamps: number[] = [];
const recentSentMessages = new Map<string, number>();
const verifiedWhatsAppNumbers = new Map<string, { exists: boolean; checkedAt: number }>();

function randomIntBetween(min: number, max: number) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.floor(lo + Math.random() * (hi - lo + 1));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pruneTrackingMaps(now: number) {
  const oneHourAgo = now - 60 * 60 * 1_000;
  while (hourlySentTimestamps.length > 0 && hourlySentTimestamps[0] < oneHourAgo) {
    hourlySentTimestamps.shift();
  }
  for (const [key, ts] of recentSentMessages.entries()) {
    if (now - ts > EVO_DEDUP_WINDOW_MS) recentSentMessages.delete(key);
  }
  for (const [num, entry] of verifiedWhatsAppNumbers.entries()) {
    if (now - entry.checkedAt > EVO_NUMBER_CACHE_TTL_MS) {
      verifiedWhatsAppNumbers.delete(num);
    }
  }
}

async function checkNumberOnWhatsApp({
  baseUrl,
  apiKey,
  instance,
  number,
}: {
  baseUrl: string;
  apiKey: string;
  instance: string;
  number: string;
}): Promise<boolean> {
  const now = Date.now();
  const cached = verifiedWhatsAppNumbers.get(number);
  if (cached && now - cached.checkedAt < EVO_NUMBER_CACHE_TTL_MS) {
    return cached.exists;
  }

  const url = `${baseUrl.replace(/\/$/, "")}/chat/whatsappNumbers/${encodeURIComponent(instance)}`;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 8_000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        apikey: apiKey,
      },
      body: JSON.stringify({ numbers: [number] }),
      signal: controller.signal,
    });

    if (!res.ok) return true; // Fail open if check endpoint unavailable
    const data = (await res.json().catch(() => null)) as
      | Array<{ exists?: boolean }>
      | null;
    if (Array.isArray(data) && data.length > 0 && typeof data[0]?.exists === "boolean") {
      const exists = data[0].exists;
      verifiedWhatsAppNumbers.set(number, { exists, checkedAt: now });
      return exists;
    }
    return true;
  } catch {
    return true;
  } finally {
    clearTimeout(t);
  }
}

export async function evolutionSendText({
  baseUrl,
  apiKey,
  instance,
  number,
  text,
  timeoutMs = 25_000,
}: {
  baseUrl: string;
  apiKey: string;
  instance: string;
  number: string;
  text: string;
  timeoutMs?: number;
}) {
  const run = async () => {
    const now = Date.now();
    pruneTrackingMaps(now);

    // 1. Duplicate protection (same recipient + same text within 5 minutes)
    const dedupKey = `${number}::${text}`;
    const lastSame = recentSentMessages.get(dedupKey);
    if (lastSame && now - lastSame < EVO_DEDUP_WINDOW_MS) {
      console.warn(`[WhatsApp Anti-Ban] Skipped duplicate message to ${number}`);
      return { skipped: true, reason: "duplicate" };
    }

    // 2. Hourly rate-limit circuit breaker
    if (hourlySentTimestamps.length >= EVO_MAX_PER_HOUR) {
      console.warn(
        `[WhatsApp Anti-Ban] Hourly cap (${EVO_MAX_PER_HOUR}/hr) reached; skipping send to ${number}`
      );
      return { skipped: true, reason: "rate_limited" };
    }

    // 3. Pre-verify number exists on WhatsApp before sending
    const exists = await checkNumberOnWhatsApp({ baseUrl, apiKey, instance, number });
    if (!exists) {
      console.warn(`[WhatsApp Anti-Ban] Number ${number} is not registered on WhatsApp; skipping`);
      return { skipped: true, reason: "not_on_whatsapp" };
    }

    // 4. Randomized inter-message cooldown (anti-burst spacing)
    if (lastEvolutionSentAt > 0) {
      const elapsed = Date.now() - lastEvolutionSentAt;
      const requiredGap = randomIntBetween(EVO_MIN_GAP_MS, EVO_MAX_GAP_MS);
      if (elapsed < requiredGap) {
        await sleep(requiredGap - elapsed);
      }
    }

    // 5. Humanized typing simulation delay (Evolution API native `delay`)
    const typingDelayMs = randomIntBetween(EVO_MIN_TYPING_MS, EVO_MAX_TYPING_MS);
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
          delay: typingDelayMs,
          linkPreview: false,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Evolution API sendText failed: ${res.status} ${res.statusText} ${body}`);
      }

      const sentAt = Date.now();
      lastEvolutionSentAt = sentAt;
      hourlySentTimestamps.push(sentAt);
      recentSentMessages.set(dedupKey, sentAt);

      return await res.json().catch(() => ({}));
    } finally {
      clearTimeout(t);
    }
  };

  // Serialize all Evolution API sends through a single queue
  const task = evolutionSendQueue.then(run, run);
  evolutionSendQueue = task.catch(() => undefined);
  return task;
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
