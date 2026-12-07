import {
  defineMiddlewares,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";

const ARABIC_TRANSLIT: Record<string, string> = {
  "\u0627": "a",
  "\u0623": "a",
  "\u0625": "e",
  "\u0622": "a",
  "\u0628": "b",
  "\u062a": "t",
  "\u0629": "a",
  "\u062b": "th",
  "\u062c": "g",
  "\u062d": "h",
  "\u062e": "kh",
  "\u062f": "d",
  "\u0630": "z",
  "\u0631": "r",
  "\u0632": "z",
  "\u0633": "s",
  "\u0634": "sh",
  "\u0635": "s",
  "\u0636": "d",
  "\u0637": "t",
  "\u0638": "z",
  "\u0639": "a",
  "\u063a": "gh",
  "\u0641": "f",
  "\u0642": "q",
  "\u0643": "k",
  "\u0644": "l",
  "\u0645": "m",
  "\u0646": "n",
  "\u0647": "h",
  "\u0648": "w",
  "\u0624": "w",
  "\u064a": "y",
  "\u0649": "a",
  "\u0626": "y",
  "\u0621": "",
  "\u0660": "0",
  "\u0661": "1",
  "\u0662": "2",
  "\u0663": "3",
  "\u0664": "4",
  "\u0665": "5",
  "\u0666": "6",
  "\u0667": "7",
  "\u0668": "8",
  "\u0669": "9",
};

function toAsciiSlug(input: string): string {
  const transliterated = Array.from(input)
    .map((ch) => ARABIC_TRANSLIT[ch] ?? ch)
    .join("");

  return transliterated
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function ensureValidProductHandle(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body === "object") {
    const rawHandle = typeof body.handle === "string" ? body.handle.trim() : "";
    const isValidAsciiHandle = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawHandle);

    if (!rawHandle || !isValidAsciiHandle) {
      const source =
        rawHandle || (typeof body.title === "string" ? body.title.trim() : "");
      const baseSlug = toAsciiSlug(source);
      const suffix = Math.random().toString(36).slice(2, 6);
      body.handle = baseSlug
        ? `${baseSlug}-${suffix}`
        : `product-${Date.now().toString(36)}`;
    }
  }
  next();
}

function sanitizeProductHandleOnUpdate(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body === "object" && "handle" in body) {
    const rawHandle = typeof body.handle === "string" ? body.handle.trim() : "";
    if (!rawHandle) {
      // Do not overwrite an existing handle with an empty string
      delete body.handle;
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawHandle)) {
      const baseSlug = toAsciiSlug(rawHandle);
      if (baseSlug) {
        body.handle = baseSlug;
      } else {
        delete body.handle;
      }
    }
  }
  next();
}

function sanitizeProductBodyOnCreateOrUpdate(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body === "object") {
    // Trim option titles on product create/update
    if (Array.isArray(body.options)) {
      body.options.forEach((opt) => {
        if (opt && typeof opt === "object" && "title" in opt) {
          const o = opt as Record<string, unknown>;
          if (typeof o.title === "string") o.title = o.title.trim();
        }
      });
    }
    if (typeof body.title === "string" && req.path.includes("/options")) {
      body.title = body.title.trim();
    }

    // Force inventory management OFF for all variants created/updated via Admin
    const forceNoInventory = (v: unknown) => {
      if (v && typeof v === "object") {
        const variant = v as Record<string, unknown>;
        variant.manage_inventory = false;
        variant.allow_backorder = true;
      }
    };

    if (Array.isArray(body.variants)) {
      body.variants.forEach(forceNoInventory);
    }
    if (Array.isArray(body.create)) {
      body.create.forEach(forceNoInventory);
    }
    if (Array.isArray(body.update)) {
      body.update.forEach(forceNoInventory);
    }
    if (req.path.includes("/variants") && !req.path.endsWith("/batch")) {
      forceNoInventory(body);
    }
  }
  next();
}

export default defineMiddlewares({
  routes: [
    {
      // Auto-generate clean ASCII handles and disable inventory tracking on product create
      matcher: "/admin/products",
      method: "POST",
      middlewares: [ensureValidProductHandle, sanitizeProductBodyOnCreateOrUpdate],
    },
    {
      // Sanitize handles/options/variants on product updates without breaking existing handles
      matcher: "/admin/products/:id",
      method: "POST",
      middlewares: [sanitizeProductHandleOnUpdate, sanitizeProductBodyOnCreateOrUpdate],
    },
    {
      // Always keep inventory management disabled for product variants & trim options
      matcher: "/admin/products/:id/*",
      method: "POST",
      middlewares: [sanitizeProductBodyOnCreateOrUpdate],
    },
    {
      // Bypass publishable key requirement for public contact form
      matcher: "/store/contact-messages",
      middlewares: [],
    },
    {
      // Allow signed order confirmation links directly from WhatsApp
      matcher: "/store/order-confirmation/*",
      middlewares: [],
    },
    {
      // Meta WhatsApp Cloud API Webhook endpoint (verification + incoming button replies)
      matcher: "/webhooks/whatsapp",
      middlewares: [],
    },
  ],
});
