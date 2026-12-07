import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import type { IFileModuleService, IOrderModuleService } from "@medusajs/framework/types";
import {
  getOrderShippingAmount,
  isBeniSuefFreeDeliveryOrder,
  isStorePickupOrder,
  verifyOrderConfirmationToken,
} from "../../../../utils/order-confirmation";
import { sendOwnerOrderStatusWhatsApp } from "../../../../subscribers/whatsapp";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5MB

function decodeTokenParam(raw: string): string {
  try {
    return decodeURIComponent(raw || "");
  } catch {
    return raw || "";
  }
}

async function fetchOrderSummary(req: MedusaRequest, orderId: string) {
  const query = req.scope.resolve("query") as any;
  const result = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "created_at",
      "metadata",
      "customer.first_name",
      "customer.last_name",
      "shipping_address.first_name",
      "shipping_address.last_name",
      "shipping_address.phone",
      "shipping_address.city",
      "shipping_address.address_1",
      "shipping_methods.name",
      "shipping_methods.amount",
      "items.id",
      "items.title",
      "items.variant_title",
      "items.metadata",
      "items.quantity",
      "items.detail.quantity",
      "items.unit_price",
      "items.total",
      "subtotal",
      "shipping_total",
      "total",
      "summary.*",
      "currency_code",
    ],
    filters: { id: orderId },
  });

  return result?.data?.[0] || null;
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const token = decodeTokenParam(req.params.token);
  const orderId = verifyOrderConfirmationToken(token);

  if (!orderId) {
    return res.status(400).json({ message: "Invalid or expired confirmation link." });
  }

  try {
    const order = await fetchOrderSummary(req, orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const pickup = isStorePickupOrder(order);
    const beniSuefFree = isBeniSuefFreeDeliveryOrder(order);
    const shippingAmount = getOrderShippingAmount(order);
    const fullName = `${order?.shipping_address?.first_name || ""} ${
      order?.shipping_address?.last_name && order?.shipping_address?.last_name !== "."
        ? order.shipping_address.last_name
        : ""
    }`.trim();
    const metadata = (order.metadata || {}) as Record<string, any>;
    const mappedItems = Array.isArray(order.items)
      ? order.items.map((it: any) => {
          const quantity = Number(it?.quantity ?? it?.detail?.quantity ?? 1) || 1;
          const unitPrice = Number(it?.unit_price ?? 0) || 0;
          const itemTotal = Number(it?.total) > 0 ? Number(it.total) : unitPrice * quantity;
          const meta = (it?.metadata || {}) as Record<string, any>;
          const metaParts = [
            meta.selected_color,
            meta.selected_size,
            ...Object.entries(meta)
              .filter(([k, v]) => k !== "selected_color" && k !== "selected_size" && typeof v === "string" && v)
              .map(([, v]) => v),
          ].filter(Boolean);
          const variantLabel =
            metaParts.length > 0
              ? metaParts.join(" / ")
              : it?.variant_title && !/default/i.test(String(it.variant_title))
              ? String(it.variant_title)
              : "";
          const titleWithVariant = variantLabel ? `${it.title} (${variantLabel})` : it.title;
          return {
            id: it.id,
            title: titleWithVariant,
            quantity,
            unit_price: unitPrice,
            total: itemTotal,
          };
        })
      : [];
    const computedSubtotal = mappedItems.reduce((sum: number, it: any) => sum + it.total, 0);
    const subtotal = Number(order.subtotal) > 0 ? Number(order.subtotal) : computedSubtotal;
    const summaryTotal = Number(order?.summary?.current_order_total ?? 0);
    const total =
      Number(order.total) > 0
        ? Number(order.total)
        : summaryTotal > 0
        ? summaryTotal
        : subtotal + shippingAmount;

    return res.status(200).json({
      order: {
        id: order.id,
        display_id: order.display_id,
        created_at: order.created_at,
        customer_name: fullName || order?.customer?.first_name || "",
        city: order?.shipping_address?.city || "",
        address: order?.shipping_address?.address_1 || "",
        items: mappedItems,
        subtotal,
        shipping_total: shippingAmount,
        total,
        currency_code: order.currency_code || "egp",
        is_store_pickup: pickup,
        is_beni_suef_free: beniSuefFree,
        confirmation_status: metadata.confirmation_status || "pending",
        shipping_payment_method: metadata.shipping_payment_method || null,
        transfer_reference: metadata.transfer_reference || null,
        receipt_url: metadata.receipt_url || null,
        confirmed_at: metadata.confirmed_at || null,
        customer_note: metadata.customer_note || null,
      },
    });
  } catch (error) {
    console.error("Failed to fetch order confirmation summary:", error);
    return res.status(500).json({ message: "Failed to load order details." });
  }
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const token = decodeTokenParam(req.params.token);
  const orderId = verifyOrderConfirmationToken(token);

  if (!orderId) {
    return res.status(400).json({ message: "Invalid or expired confirmation link." });
  }

  const body = (req.body || {}) as {
    action?: "confirm" | "cancel";
    payment_method?: "instapay" | "vodafone_cash" | "store_pickup" | "free_delivery";
    transfer_reference?: string;
    receipt_image_base64?: string;
    receipt_filename?: string;
    note?: string;
  };

  if (body.action !== "confirm" && body.action !== "cancel") {
    return res.status(400).json({ message: "Action must be 'confirm' or 'cancel'." });
  }

  try {
    const order = await fetchOrderSummary(req, orderId);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const pickup = isStorePickupOrder(order);
    const beniSuefFree = isBeniSuefFreeDeliveryOrder(order);
    const shippingAmount = getOrderShippingAmount(order);
    const currentMetadata = ((order.metadata || {}) as Record<string, unknown>);
    let receiptUrl: string | undefined =
      typeof currentMetadata.receipt_url === "string" ? currentMetadata.receipt_url : undefined;

    if (body.action === "confirm" && body.receipt_image_base64) {
      const match = String(body.receipt_image_base64).match(
        /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
      );
      if (!match) {
        return res.status(400).json({
          message: "Invalid image format. Please upload JPG, PNG, or WEBP.",
        });
      }

      const rawMime = match[1].toLowerCase();
      const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
      const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
      const stripped = match[2].replace(/\s+/g, "");
      const buffer = Buffer.from(stripped, "base64");

      if (buffer.byteLength === 0 || buffer.byteLength > MAX_RECEIPT_BYTES) {
        return res.status(400).json({
          message: "Receipt image must be under 5MB.",
        });
      }

      const normalizedBase64 = buffer.toString("base64");
      const filename = `receipt-${orderId}-${Date.now()}.${ext}`;

      try {
        const fileService = req.scope.resolve(Modules.FILE) as IFileModuleService;
        const createdFiles = await fileService.createFiles([
          {
            filename,
            mimeType,
            content: normalizedBase64,
            access: "public",
          },
        ]);
        if (createdFiles?.[0]?.url) {
          receiptUrl = createdFiles[0].url;
        }
      } catch (uploadErr) {
        console.error("Failed to upload shipping receipt image:", uploadErr);
        return res.status(500).json({
          message: "Failed to upload receipt image. Please try again or send via WhatsApp.",
        });
      }
    }

    const confirmationStatus = body.action === "confirm" ? "confirmed" : "cancelled";
    const confirmedAt = new Date().toISOString();
    const paymentMethod = pickup
      ? "store_pickup"
      : beniSuefFree || shippingAmount === 0
      ? "free_delivery"
      : body.payment_method || (typeof currentMetadata.shipping_payment_method === "string" ? currentMetadata.shipping_payment_method : "instapay");
    const transferReference = body.transfer_reference?.trim() || undefined;
    const customerNote = body.note?.trim() || undefined;

    const nextMetadata: Record<string, unknown> = {
      ...currentMetadata,
      confirmation_status: confirmationStatus,
      shipping_deposit_amount: shippingAmount,
      shipping_payment_method: paymentMethod,
      ...(transferReference ? { transfer_reference: transferReference } : {}),
      ...(receiptUrl ? { receipt_url: receiptUrl } : {}),
      ...(customerNote ? { customer_note: customerNote } : {}),
      confirmed_at: confirmedAt,
    };

    const orderService = req.scope.resolve(Modules.ORDER) as IOrderModuleService;
    await orderService.updateOrders(orderId, {
      metadata: nextMetadata,
    });

    // Notify store owner on WhatsApp (non-blocking)
    await sendOwnerOrderStatusWhatsApp({
      type: body.action === "confirm" ? "owner_order_confirmed" : "owner_order_cancelled",
      order,
      shippingAmount,
      paymentMethod,
      transferReference,
      receiptUrl,
      note: customerNote,
      isPickup: pickup,
    }).catch((err) => {
      console.error("Failed sending WhatsApp alert to owner:", err);
    });

    return res.status(200).json({
      success: true,
      confirmation_status: confirmationStatus,
      receipt_url: receiptUrl || null,
      confirmed_at: confirmedAt,
    });
  } catch (error) {
    console.error("Failed to update order confirmation:", error);
    return res.status(500).json({ message: "Failed to submit order confirmation." });
  }
}
