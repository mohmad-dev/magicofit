import { MedusaContainer } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
} from "@medusajs/framework/utils";
import { createShippingOptionsWorkflow } from "@medusajs/medusa/core-flows";

/**
 * Idempotent migration script to ensure a free Store Pickup shipping option exists
 * for Beni Suef branch ("الاستلام من فرع بني سويف").
 */
export default async function store_pickup_shipping({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const regionModuleService = container.resolve(ModuleRegistrationName.REGION);

  logger.info("=== Beni Suef Store Pickup Shipping Setup ===");

  const existingRegions = await regionModuleService.listRegions();
  const egyptRegion = existingRegions.find((r: any) => r.currency_code === "egp");

  if (!egyptRegion) {
    logger.error("Egypt region not found. Run egypt-region-setup first.");
    return;
  }

  const { data: shippingProfileResult } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  });
  const shippingProfile = shippingProfileResult?.[0];
  if (!shippingProfile) {
    logger.error("Shipping profile not found.");
    return;
  }

  const { data: allFulfillmentSets } = await query.graph({
    entity: "fulfillment_set",
    fields: ["id", "name", "service_zones.*", "service_zones.geo_zones.*"],
  });

  let serviceZoneId: string | null = null;
  for (const fs of allFulfillmentSets) {
    if (fs.service_zones?.length > 0) {
      for (const sz of fs.service_zones) {
        if (sz.geo_zones?.some((gz: any) => gz.country_code === "eg")) {
          serviceZoneId = sz.id;
          break;
        }
      }
    }
    if (serviceZoneId) break;
  }

  if (!serviceZoneId) {
    for (const fs of allFulfillmentSets) {
      if (fs.service_zones?.[0]?.id) {
        serviceZoneId = fs.service_zones[0].id;
        break;
      }
    }
  }

  if (!serviceZoneId) {
    logger.error("No service zone found. Run egypt-region-setup first.");
    return;
  }

  const { data: existingOptions } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "name", "type.code"],
  });

  const pickupExists = existingOptions.some(
    (opt: any) =>
      opt.type?.code === "store-pickup" ||
      String(opt.name || "").toLowerCase().includes("store pickup") ||
      String(opt.name || "").includes("الاستلام من فرع")
  );

  const beniSuefFreeExists = existingOptions.some(
    (opt: any) =>
      opt.type?.code === "beni-suef" ||
      String(opt.name || "").toLowerCase().includes("beni suef free") ||
      String(opt.name || "").includes("بني سويف (0")
  );

  const optionsToCreate: any[] = [];

  if (!pickupExists) {
    optionsToCreate.push({
      name: "Store Pickup - Beni Suef (الاستلام من فرع بني سويف)",
      price_type: "flat" as const,
      provider_id: "manual_manual",
      service_zone_id: serviceZoneId,
      shipping_profile_id: shippingProfile.id,
      type: {
        label: "Store Pickup",
        description: "استلام مجاني من فرع بني سويف، بجوار قاعة القصر",
        code: "store-pickup",
      },
      prices: [
        {
          currency_code: "egp",
          amount: 0,
        },
        {
          region_id: egyptRegion.id,
          amount: 0,
        },
      ],
      rules: [
        {
          attribute: "is_return",
          value: "false",
          operator: "eq" as const,
        },
      ],
    });
  }

  if (!beniSuefFreeExists) {
    optionsToCreate.push({
      name: "توصيل ومعاينة مجانية - بني سويف (0 ج.م.)",
      price_type: "flat" as const,
      provider_id: "manual_manual",
      service_zone_id: serviceZoneId,
      shipping_profile_id: shippingProfile.id,
      type: {
        label: "Beni Suef Free Delivery",
        description: "التوصيل والمعاينة مجاناً داخل بني سويف",
        code: "beni-suef",
      },
      prices: [
        {
          currency_code: "egp",
          amount: 0,
        },
        {
          region_id: egyptRegion.id,
          amount: 0,
        },
      ],
      rules: [
        {
          attribute: "is_return",
          value: "false",
          operator: "eq" as const,
        },
      ],
    });
  }

  if (optionsToCreate.length === 0) {
    logger.info("Store Pickup and Beni Suef Free Delivery shipping options already exist. Skipping.");
    return;
  }

  await createShippingOptionsWorkflow(container).run({
    input: optionsToCreate,
  });

  logger.info(`=== Created ${optionsToCreate.length} Free Beni Suef / Store Pickup Option(s) ===`);
}
