import fs from "fs";
import path from "path";
import { MedusaContainer } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createCollectionsWorkflow,
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows";

interface DemoVariantSpec {
  size: string;
  sku: string;
  priceEgp: number;
  qty: number;
}

interface DemoProductSpec {
  title: string;
  handle: string;
  subtitle: string;
  description: string;
  categoryHandle: string;
  collectionHandles: string[];
  accentColor: string;
  bgTint: string;
  code: string;
  variants: DemoVariantSpec[];
}

function buildDemoSvg({
  title,
  subtitle,
  accentColor,
  bgTint,
  code,
  viewLabel,
  altMode,
}: {
  title: string;
  subtitle: string;
  accentColor: string;
  bgTint: string;
  code: string;
  viewLabel: string;
  altMode: boolean;
}) {
  const safeTitle = title.replace(/[<>&"]/g, "");
  const safeSub = subtitle.replace(/[<>&"]/g, "");
  const stripeColor = altMode ? "#111318" : accentColor;
  const bodyColor = altMode ? "#1C1F26" : bgTint;
  const textColor = altMode ? "#F5F5F5" : "#111318";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1125" viewBox="0 0 900 1125" role="img" aria-label="${safeTitle}">
  <rect width="900" height="1125" fill="#F5F5F5"/>
  <rect x="44" y="44" width="812" height="1037" rx="36" fill="${bodyColor}" stroke="#E5E5E5" stroke-width="3"/>
  <circle cx="450" cy="430" r="240" fill="${stripeColor}" fill-opacity="0.12"/>
  <path d="M275 300 L355 245 L450 285 L545 245 L625 300 L680 420 L595 460 L570 390 L570 690 L330 690 L330 390 L305 460 L220 420 Z" fill="${stripeColor}" opacity="0.92"/>
  <rect x="382" y="370" width="136" height="136" rx="22" fill="#FFFFFF" fill-opacity="0.92"/>
  <text x="450" y="452" font-family="Arial, sans-serif" font-size="42" font-weight="800" fill="#111318" text-anchor="middle">${code}</text>
  <text x="450" y="810" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="${textColor}" text-anchor="middle">${safeTitle}</text>
  <text x="450" y="862" font-family="Arial, sans-serif" font-size="22" font-weight="600" fill="#737373" text-anchor="middle">${safeSub}</text>
  <rect x="330" y="920" width="240" height="48" rx="24" fill="#0F1115"/>
  <text x="450" y="951" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF" text-anchor="middle">MAGICOFIT • ${viewLabel}</text>
</svg>`;
}

const DEMO_PRODUCTS: DemoProductSpec[] = [
  {
    title: "تيشيرت الأهلي الأساسي 2026 - نسخة اللاعبين",
    handle: "ahly-home-2026-pro",
    subtitle: "خامة خفيفة بتهوية عالية مناسبة للملاعب والتمرين",
    description:
      "تيشيرت رياضي عالي الجودة بخامة تسمح بمرور الهواء مع تفاصيل مطرزة متينة، متاح بمقاسات متعددة ومخزون فعلي لكل مقاس.",
    categoryHandle: "club-jerseys",
    collectionHandles: ["منتجات-مميزة", "الأكثر-مبيعاً"],
    accentColor: "#B91C1C",
    bgTint: "#FFFFFF",
    code: "AHL 26",
    variants: [
      { size: "S", sku: "MF-AHL26-S", priceEgp: 650, qty: 6 },
      { size: "M", sku: "MF-AHL26-M", priceEgp: 650, qty: 14 },
      { size: "L", sku: "MF-AHL26-L", priceEgp: 650, qty: 4 },
      { size: "XL", sku: "MF-AHL26-XL", priceEgp: 650, qty: 0 },
    ],
  },
  {
    title: "تيشيرت ريال مدريد الأبيض 2026",
    handle: "real-madrid-home-2026",
    subtitle: "إصدار كلاسيكي بتفاصيل ذهبية أنيقة",
    description:
      "تيشيرت نادي ريال مدريد بتصميم أنيق ولمسات ذهبية، مناسب للتمارين والاستخدام اليومي.",
    categoryHandle: "club-jerseys",
    collectionHandles: ["منتجات-مميزة", "new-arrivals"],
    accentColor: "#D97706",
    bgTint: "#FFFFFF",
    code: "RMA 26",
    variants: [
      { size: "M", sku: "MF-RMA26-M", priceEgp: 690, qty: 9 },
      { size: "L", sku: "MF-RMA26-L", priceEgp: 690, qty: 11 },
      { size: "XL", sku: "MF-RMA26-XL", priceEgp: 690, qty: 2 },
      { size: "XXL", sku: "MF-RMA26-XXL", priceEgp: 690, qty: 0 },
    ],
  },
  {
    title: "حذاء كرة قدم تيربو برو - عشب صناعي",
    handle: "turbo-pro-turf-boots",
    subtitle: "نعل مرن لثبات أعلى على الملاعب الخماسية",
    description:
      "حذاء كرة قدم عملي بنعل مخصص للملاعب الصناعية يوفر تحكم أفضل في الكرة وتوازن سريع أثناء الجري.",
    categoryHandle: "football-boots",
    collectionHandles: ["الأكثر-مبيعاً", "new-arrivals"],
    accentColor: "#D9480F",
    bgTint: "#FFFFFF",
    code: "TF PRO",
    variants: [
      { size: "41", sku: "MF-BOOT-41", priceEgp: 1350, qty: 5 },
      { size: "42", sku: "MF-BOOT-42", priceEgp: 1350, qty: 8 },
      { size: "43", sku: "MF-BOOT-43", priceEgp: 1350, qty: 0 },
      { size: "44", sku: "MF-BOOT-44", priceEgp: 1350, qty: 3 },
    ],
  },
  {
    title: "ترينج تمرين كامل الماجيكو - أسود",
    handle: "magicofit-training-tracksuit-black",
    subtitle: "جاكيت + بنطلون بقصة رياضية مريحة",
    description:
      "طقم تدريب متكامل بخامة مطاطية مريحة مناسبة للشتاء والإحماء قبل المباريات.",
    categoryHandle: "training-kits",
    collectionHandles: ["منتجات-مميزة", "new-arrivals"],
    accentColor: "#0F1115",
    bgTint: "#FFFFFF",
    code: "TRK 01",
    variants: [
      { size: "M", sku: "MF-TRK01-M", priceEgp: 980, qty: 7 },
      { size: "L", sku: "MF-TRK01-L", priceEgp: 980, qty: 10 },
      { size: "XL", sku: "MF-TRK01-XL", priceEgp: 980, qty: 0 },
    ],
  },
  {
    title: "شورت تدريب جري سريع الجفاف",
    handle: "quick-dry-training-shorts",
    subtitle: "خفة وحركة حرة مع جيوب بسوستة",
    description:
      "شورت رياضي خفيف بجيوب آمنة بسوستة، مثالي للجيم والجري اليومي.",
    categoryHandle: "training-kits",
    collectionHandles: ["الأكثر-مبيعاً"],
    accentColor: "#2563EB",
    bgTint: "#FFFFFF",
    code: "SHRT 9",
    variants: [
      { size: "S", sku: "MF-SHRT9-S", priceEgp: 360, qty: 0 },
      { size: "M", sku: "MF-SHRT9-M", priceEgp: 360, qty: 15 },
      { size: "L", sku: "MF-SHRT9-L", priceEgp: 360, qty: 12 },
    ],
  },
  {
    title: "شراب كرة قدم ضاغط + شنكار حماية",
    handle: "grip-socks-shinguard-bundle",
    subtitle: "ثبات مضاد للانزلاق داخل الحذاء",
    description:
      "مجموعة شراب رياضي مانع للانزلاق مع واقي قصبة خفيف لحماية ممتازة أثناء اللعب.",
    categoryHandle: "accessories",
    collectionHandles: ["new-arrivals", "الأكثر-مبيعاً"],
    accentColor: "#059669",
    bgTint: "#FFFFFF",
    code: "GRIP X",
    variants: [
      { size: "Standard", sku: "MF-GRIP-STD", priceEgp: 240, qty: 25 },
      { size: "Pro Fit", sku: "MF-GRIP-PRO", priceEgp: 290, qty: 0 },
    ],
  },
];

export default async function seed_local_demo({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const link = container.resolve(ContainerRegistrationKeys.LINK);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT
  );
  const regionModuleService = container.resolve(ModuleRegistrationName.REGION);

  const backendUrl = (
    process.env.MEDUSA_BACKEND_URL || "http://localhost:9000"
  ).replace(/\/$/, "");

  logger.info("=== MagicOFit Local Demo Seed Starting ===");

  // 1. Generate local studio SVG product images into backend static/demo/
  const staticDemoDir = path.join(process.cwd(), "static", "demo");
  fs.mkdirSync(staticDemoDir, { recursive: true });
  for (const p of DEMO_PRODUCTS) {
    fs.writeFileSync(
      path.join(staticDemoDir, `${p.handle}-1.svg`),
      buildDemoSvg({
        title: p.title,
        subtitle: p.subtitle,
        accentColor: p.accentColor,
        bgTint: p.bgTint,
        code: p.code,
        viewLabel: "FRONT VIEW",
        altMode: false,
      }),
      "utf8"
    );
    fs.writeFileSync(
      path.join(staticDemoDir, `${p.handle}-2.svg`),
      buildDemoSvg({
        title: p.title,
        subtitle: p.subtitle,
        accentColor: p.accentColor,
        bgTint: p.bgTint,
        code: p.code,
        viewLabel: "DETAIL EDITION",
        altMode: true,
      }),
      "utf8"
    );
  }
  logger.info(`Generated local demo product images in ${staticDemoDir}`);

  // 2. Sales Channel
  const { data: existingChannels } = await query.graph({
    entity: "sales_channel",
    fields: ["id", "name"],
  });
  let salesChannel: any = existingChannels?.[0];
  if (!salesChannel) {
    const {
      result: [createdChannel],
    } = await createSalesChannelsWorkflow(container).run({
      input: {
        salesChannelsData: [
          {
            name: "MagicOFit Store",
            description: "MagicOFit Default Storefront Channel",
          },
        ],
      },
    });
    salesChannel = createdChannel;
  }

  // 3. Publishable API Key
  const { data: existingKeys } = await query.graph({
    entity: "api_key",
    fields: ["id", "token", "type"],
  });
  let publishableKey: any = existingKeys?.find((k: any) => k.type === "publishable");
  if (!publishableKey) {
    const {
      result: [createdKey],
    } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          {
            title: "MagicOFit Local Publishable Key",
            type: "publishable",
            created_by: "",
          },
        ],
      },
    });
    publishableKey = createdKey;
  }

  await linkSalesChannelsToApiKeyWorkflow(container)
    .run({
      input: {
        id: publishableKey.id,
        add: [salesChannel.id],
      },
    })
    .catch(() => {});

  // 4. Store
  const { data: existingStores } = await query.graph({
    entity: "store",
    fields: ["id", "name"],
  });
  if (!existingStores || existingStores.length === 0) {
    await createStoresWorkflow(container).run({
      input: {
        stores: [
          {
            name: "MagicOFit - الماجيكو للرياضة",
            supported_currencies: [
              { currency_code: "egp", is_default: true },
            ],
            default_sales_channel_id: salesChannel.id,
          },
        ],
      },
    });
  }

  // 5. Egypt Region
  const existingRegions = await regionModuleService.listRegions();
  let egyptRegion = existingRegions.find((r: any) => r.currency_code === "egp");
  if (!egyptRegion) {
    const { result: regionResult } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: "Egypt",
            currency_code: "egp",
            countries: ["eg"],
            payment_providers: ["pp_system_default"],
          },
        ],
      },
    });
    egyptRegion = regionResult[0];

    await createTaxRegionsWorkflow(container)
      .run({
        input: [{ country_code: "eg", provider_id: "tp_system" }],
      })
      .catch(() => {});
  }

  // 6. Stock Location (Beni Suef Branch)
  const { data: existingLocations } = await query.graph({
    entity: "stock_location",
    fields: ["id", "name"],
  });
  let stockLocation: any = existingLocations?.[0];
  if (!stockLocation) {
    const { result: locResult } = await createStockLocationsWorkflow(
      container
    ).run({
      input: {
        locations: [
          {
            name: "فرع بني سويف - الماجيكو للرياضة",
            address: {
              city: "بني سويف",
              country_code: "eg",
              address_1: "بني سويف، بجوار قاعة القصر",
            },
          },
        ],
      },
    });
    stockLocation = locResult[0];

    await link
      .create({
        [Modules.STOCK_LOCATION]: {
          stock_location_id: stockLocation.id,
        },
        [Modules.FULFILLMENT]: {
          fulfillment_provider_id: "manual_manual",
        },
      })
      .catch(() => {});
  }

  await linkSalesChannelsToStockLocationWorkflow(container)
    .run({
      input: {
        id: stockLocation.id,
        add: [salesChannel.id],
      },
    })
    .catch(() => {});

  // 7. Shipping Profile & Fulfillment Set + Service Zone
  const { data: shippingProfiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  });
  let shippingProfile: any = shippingProfiles?.[0];
  if (!shippingProfile) {
    const { result: createdProfiles } = await createShippingProfilesWorkflow(
      container
    ).run({
      input: {
        data: [{ name: "Default Shipping Profile", type: "default" }],
      },
    });
    shippingProfile = createdProfiles[0];
  }

  const { data: existingFulfillmentSets } = await query.graph({
    entity: "fulfillment_set",
    fields: ["id", "name", "service_zones.*", "service_zones.geo_zones.*"],
  });

  let serviceZoneId: string | null = null;
  for (const fsItem of existingFulfillmentSets || []) {
    for (const sz of fsItem.service_zones || []) {
      if (sz.geo_zones?.some((gz: any) => gz.country_code === "eg")) {
        serviceZoneId = sz.id;
        break;
      }
    }
    if (serviceZoneId) break;
  }

  if (!serviceZoneId) {
    const fSet = await fulfillmentModuleService.createFulfillmentSets({
      name: "Egypt Delivery & Beni Suef Branch",
      type: "shipping",
      service_zones: [
        {
          name: "Egypt",
          geo_zones: [{ country_code: "eg", type: "country" as const }],
        },
      ],
    });
    await link
      .create({
        [Modules.STOCK_LOCATION]: {
          stock_location_id: stockLocation.id,
        },
        [Modules.FULFILLMENT]: {
          fulfillment_set_id: fSet.id,
        },
      })
      .catch(() => {});
    serviceZoneId = fSet.service_zones[0].id;
  }

  // 8. Shipping Options (Store Pickup 0 EGP, Beni Suef Free 0 EGP, Cairo/Giza 60 EGP, Alexandria 75 EGP)
  const { data: existingShippingOpts } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "type.code"],
  });
  const existingCodes = new Set(
    (existingShippingOpts || []).map((o: any) => o.type?.code).filter(Boolean)
  );

  const desiredShippingOpts = [
    {
      code: "store-pickup",
      name: "Store Pickup - Beni Suef (الاستلام من فرع بني سويف)",
      label: "Store Pickup",
      description: "استلام مجاني من فرع بني سويف، بجوار قاعة القصر",
      amount: 0,
    },
    {
      code: "beni-suef",
      name: "توصيل ومعاينة مجانية - بني سويف (0 ج.م.)",
      label: "Beni Suef Free Delivery",
      description: "التوصيل والمعاينة مجاناً داخل بني سويف",
      amount: 0,
    },
    {
      code: "cairo",
      name: "شحن القاهرة (60 ج.م.)",
      label: "Cairo Shipping",
      description: "توصيل سريع خلال 1-3 أيام عمل",
      amount: 60,
    },
    {
      code: "giza",
      name: "شحن الجيزة (60 ج.م.)",
      label: "Giza Shipping",
      description: "توصيل سريع خلال 1-3 أيام عمل",
      amount: 60,
    },
    {
      code: "alexandria",
      name: "شحن الإسكندرية (75 ج.م.)",
      label: "Alexandria Shipping",
      description: "توصيل خلال 2-4 أيام عمل",
      amount: 75,
    },
  ].filter((opt) => !existingCodes.has(opt.code));

  if (desiredShippingOpts.length > 0 && serviceZoneId) {
    await createShippingOptionsWorkflow(container).run({
      input: desiredShippingOpts.map((opt) => ({
        name: opt.name,
        price_type: "flat" as const,
        provider_id: "manual_manual",
        service_zone_id: serviceZoneId!,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: opt.label,
          description: opt.description,
          code: opt.code,
        },
        prices: [
          { currency_code: "egp", amount: opt.amount },
          { region_id: egyptRegion.id, amount: opt.amount },
        ],
        rules: [
          { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
          { attribute: "is_return", value: "false", operator: "eq" as const },
        ],
      })),
    });
  }

  // 9. Categories
  const categorySpecs = [
    { name: "قمصان الأندية", handle: "club-jerseys" },
    { name: "أحذية كرة القدم", handle: "football-boots" },
    { name: "أطقم التدريب", handle: "training-kits" },
    { name: "إكسسوارات رياضية", handle: "accessories" },
  ];
  const { data: existingCategories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
  });
  const existingCatHandles = new Set(
    (existingCategories || []).map((c: any) => c.handle)
  );
  const missingCats = categorySpecs.filter((c) => !existingCatHandles.has(c.handle));
  if (missingCats.length > 0) {
    await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: missingCats.map((c) => ({
          name: c.name,
          handle: c.handle,
          is_active: true,
        })),
      },
    });
  }
  const { data: allCategories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
  });
  const categoryIdByHandle = new Map(
    (allCategories || []).map((c: any) => [c.handle, c.id])
  );

  // 10. Collections (matching Home page handles)
  const collectionSpecs = [
    { title: "منتجات مميزة", handle: "منتجات-مميزة" },
    { title: "الأكثر مبيعاً", handle: "الأكثر-مبيعاً" },
    { title: "وصل حديثاً", handle: "new-arrivals" },
  ];
  const { data: existingCollections } = await query.graph({
    entity: "product_collection",
    fields: ["id", "handle"],
  });
  const existingColHandles = new Set(
    (existingCollections || []).map((c: any) => c.handle)
  );
  const missingCols = collectionSpecs.filter((c) => !existingColHandles.has(c.handle));
  if (missingCols.length > 0) {
    await createCollectionsWorkflow(container).run({
      input: {
        collections: missingCols.map((c) => ({
          title: c.title,
          handle: c.handle,
        })),
      },
    });
  }
  const { data: allCollections } = await query.graph({
    entity: "product_collection",
    fields: ["id", "handle"],
  });
  const collectionIdByHandle = new Map(
    (allCollections || []).map((c: any) => [c.handle, c.id])
  );

  // 11. Products with real per-size inventory & local images
  const { data: existingProducts } = await query.graph({
    entity: "product",
    fields: ["id", "handle"],
  });
  const existingProdHandles = new Set(
    (existingProducts || []).map((p: any) => p.handle)
  );

  const missingProducts = DEMO_PRODUCTS.filter(
    (p) => !existingProdHandles.has(p.handle)
  );

  if (missingProducts.length > 0) {
    await createProductsWorkflow(container).run({
      input: {
        products: missingProducts.map((p) => {
          const catId = categoryIdByHandle.get(p.categoryHandle);
          const colId = collectionIdByHandle.get(p.collectionHandles[0]);
          const img1 = `${backendUrl}/static/demo/${p.handle}-1.svg`;
          const img2 = `${backendUrl}/static/demo/${p.handle}-2.svg`;

          return {
            title: p.title,
            handle: p.handle,
            subtitle: p.subtitle,
            description: p.description,
            thumbnail: img1,
            category_ids: catId ? [catId] : [],
            collection_id: colId,
            status: ProductStatus.PUBLISHED,
            shipping_profile_id: shippingProfile.id,
            images: [{ url: img1 }, { url: img2 }],
            options: [
              {
                title: "Size",
                values: p.variants.map((v) => v.size),
              },
            ],
            variants: p.variants.map((v) => ({
              title: v.size,
              sku: v.sku,
              manage_inventory: true,
              allow_backorder: false,
              options: {
                Size: v.size,
              },
              prices: [
                {
                  currency_code: "egp",
                  amount: v.priceEgp,
                },
              ],
            })),
            sales_channels: [{ id: salesChannel.id }],
          };
        }),
      },
    });
    logger.info(`Created ${missingProducts.length} local demo products.`);
  }

  // 12. Inventory levels per variant SKU (including 0-qty out-of-stock sizes)
  const qtyBySku = new Map<string, number>();
  for (const p of DEMO_PRODUCTS) {
    for (const v of p.variants) {
      qtyBySku.set(v.sku, v.qty);
    }
  }

  const { data: inventoryItems } = await query.graph({
    entity: "inventory_item",
    fields: ["id", "sku", "location_levels.id"],
  });

  const missingLevels = (inventoryItems || [])
    .filter(
      (item: any) =>
        qtyBySku.has(item.sku) &&
        (!Array.isArray(item.location_levels) || item.location_levels.length === 0)
    )
    .map((item: any) => ({
      location_id: stockLocation.id,
      inventory_item_id: item.id,
      stocked_quantity: qtyBySku.get(item.sku) ?? 0,
    }));

  if (missingLevels.length > 0) {
    await createInventoryLevelsWorkflow(container).run({
      input: {
        inventory_levels: missingLevels,
      },
    });
    logger.info(`Seeded ${missingLevels.length} per-size inventory levels.`);
  }

  logger.info("=== Local Demo Seed Complete ===");
  logger.info(`SEED_PUBLISHABLE_KEY=${publishableKey.token}`);
  logger.info(`SEED_REGION_ID=${egyptRegion.id}`);
}
