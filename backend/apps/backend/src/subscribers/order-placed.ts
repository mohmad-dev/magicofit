import {
  type SubscriberArgs,
  type SubscriberConfig,
} from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import {
  isWhatsAppNotificationsEnabled,
  sendOrderCreatedWhatsApp,
} from "./whatsapp";
import { buildOrderConfirmationUrl } from "../utils/order-confirmation";

/**
 * Order Placed Subscriber
 *
 * Sends WhatsApp order confirmation message containing the real dynamic shipping fee
 * and signed confirmation link when an order is created.
 */
export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);

  try {
    const orderId = data.id;

    if (!isWhatsAppNotificationsEnabled()) {
      logger.info("WhatsApp notifications disabled - skipping");
      return;
    }

    const query = container.resolve("query");
    const orderData = await query.graph({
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
        "items.title",
        "items.variant_title",
        "items.metadata",
        "items.quantity",
        "items.detail.quantity",
        "items.unit_price",
        "subtotal",
        "shipping_total",
        "total",
        "summary.*",
        "currency_code",
      ],
      filters: { id: orderId },
    });

    const order = orderData?.data?.[0];
    if (!order) {
      logger.warn(`Order ${orderId} not found - skipping WhatsApp notification`);
      return;
    }

    const confirmUrl = buildOrderConfirmationUrl(order.id, "ar");

    await sendOrderCreatedWhatsApp({
      order,
      confirmUrl,
    });

    logger.info(`Order ${orderId} WhatsApp confirmation sent successfully`);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(`Error processing order placement: ${errorMessage}`);
  }
}

export const config: SubscriberConfig = {
  event: ["order.created", "order.placed"],
  context: {
    subscriberId: "order-placed-subscriber",
  },
};
