import crypto from "crypto";

function getConfirmationSecret(): string {
  return process.env.JWT_SECRET || "supersecret";
}

function signOrderId(orderId: string): string {
  return crypto
    .createHmac("sha256", getConfirmationSecret())
    .update(`order-confirm:${orderId}`)
    .digest("base64url");
}

export function createOrderConfirmationToken(orderId: string): string {
  const sig = signOrderId(orderId);
  return `${orderId}.${sig}`;
}

export function verifyOrderConfirmationToken(token: string): string | null {
  if (!token || typeof token !== "string") return null;
  const lastDot = token.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === token.length - 1) return null;

  const orderId = token.slice(0, lastDot);
  const providedSig = token.slice(lastDot + 1);
  if (!orderId || !providedSig) return null;

  const expectedSig = signOrderId(orderId);
  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);

  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  return orderId;
}

export function buildOrderConfirmationUrl(orderId: string, locale = "ar"): string {
  const baseUrl = (process.env.STOREFRONT_URL || "https://magicofit.shop").replace(/\/$/, "");
  const token = createOrderConfirmationToken(orderId);
  return `${baseUrl}/${locale}/orders/confirm/${encodeURIComponent(token)}`;
}

export function isStorePickupOrder(order: any): boolean {
  if (order?.metadata?.delivery_method === "pickup") return true;
  const methodName = String(order?.shipping_methods?.[0]?.name || "").toLowerCase();
  if (
    methodName.includes("pickup") ||
    methodName.includes("الاستلام") ||
    methodName.includes("فرع")
  ) {
    return true;
  }
  const address = String(order?.shipping_address?.address_1 || "");
  if (address.includes("الاستلام من فرع")) {
    return true;
  }
  return false;
}

export function isBeniSuefFreeDeliveryOrder(order: any): boolean {
  if (isStorePickupOrder(order)) return false;
  if (order?.metadata?.free_beni_suef_delivery === true) return true;
  const city = String(order?.shipping_address?.city || "").trim().toLowerCase();
  if (!city) return false;
  return (
    city.includes("بني سويف") ||
    city.includes("بنى سويف") ||
    city.includes("beni suef") ||
    city.includes("beni-suef")
  );
}

export function getOrderShippingAmount(order: any): number {
  if (isStorePickupOrder(order) || isBeniSuefFreeDeliveryOrder(order)) return 0;
  const shippingTotal = Number(order?.shipping_total);
  if (!Number.isNaN(shippingTotal) && shippingTotal > 0) {
    return shippingTotal;
  }
  const firstMethodAmount = Number(order?.shipping_methods?.[0]?.amount);
  if (!Number.isNaN(firstMethodAmount) && firstMethodAmount > 0) {
    return firstMethodAmount;
  }
  return 0;
}
