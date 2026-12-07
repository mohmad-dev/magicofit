"use server";

import { medusaClient } from "@/lib/medusa-client";
import { cookies } from "next/headers";

interface CartItem {
  productId: string;
  name: string;
  image: string;
  price: number;
  quantity: number;
  variant?: {
    size?: string;
    color?: string;
    options?: Record<string, string>;
  };
  variantId?: string;
}

interface ShippingAddress {
  fullName: string;
  phone: string;
  email?: string;
  address: string;
  city: string;
}

// Arabic governorate name to shipping option code mapping
// Maps Arabic governorate name to the shipping option type code in Dashboard
const GOVERNORATE_TO_SHIPPING_CODE: Record<string, string> = {
  "القاهرة": "cairo",
  "الجيزة": "giza",
  "الإسكندرية": "alexandria",
  "القليوبية": "qalyubia",
  "الفيوم": "fayoum",
  "الفايوم": "fayoum", // Alternative spelling
  "بني سويف": "beni-suef",
  "المنيا": "minya",
  "أسيوط": "assiut",
  "سوهاج": "sohag",
  "قنا": "qena",
  "الأقصر": "luxor",
  "أسوان": "aswan",
  "الدقهلية": "dakahlia",
  "الشرقية": "sharqia",
  "كفر الشيخ": "kafr-el-sheikh",
  "الغربية": "gharbia",
  "المنوفية": "monufia",
  "البحيرة": "beheira",
  "دمياط": "damietta",
  "بورسعيد": "port-said",
  "الإسماعيلية": "ismailia",
  "السويس": "suez",
  "شمال سيناء": "north-sinai",
  "جنوب سيناء": "south-sinai",
  "البحر الأحمر": "red-sea",
  "الوادي الجديد": "new-valley",
  "مطروح": "matrouh",
};

interface CheckoutData {
  items: CartItem[];
  shippingAddress: ShippingAddress;
  medusaCartId?: string | null;
  deliveryMethod?: "delivery" | "pickup";
}

export async function processDirectOrder(data: CheckoutData) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("_medusa_jwt");
    const authHeaders: Record<string, string> = {};
    if (sessionCookie?.value) {
      authHeaders["Authorization"] = `Bearer ${sessionCookie.value}`;
    }

    // Fetch logged in customer email if available
    let customerEmail: string | undefined;
    if (sessionCookie?.value) {
      try {
        const customerRes: any = await medusaClient.get("/store/customers/me", { headers: authHeaders });
        const customer = customerRes.customer || customerRes;
        if (customer?.email) {
          customerEmail = customer.email;
        }
      } catch (err) {
        console.error("Failed to fetch customer email in checkout action:", err);
      }
    }

    // Resolve live Egypt/EGP region dynamically so a stale env region ID can never break checkout
    let resolvedRegionId: string | undefined;
    try {
      const regionsRes: any = await medusaClient.get("/store/regions", { headers: authHeaders });
      const regions = regionsRes?.regions || [];
      const liveRegion =
        regions.find((r: any) => String(r?.currency_code || "").toLowerCase() === "egp") ||
        regions[0];
      resolvedRegionId = liveRegion?.id;
    } catch (regionErr) {
      console.error("Failed to fetch live regions in checkout action:", regionErr);
    }

    // Always create a new cart to ensure it's clean and has correct items/prices
    const cartRes: any = await medusaClient.post('/store/carts', {
      region_id: resolvedRegionId || process.env.NEXT_PUBLIC_MEDUSA_REGION_ID || undefined,
    }, { headers: authHeaders });
    const cart = cartRes.cart || cartRes;
    if (!cart?.id) return { success: false, error: "Failed to create cart" };
    const cartId = cart.id;

    // Add Line Items to the new cart
    for (const item of data.items) {
      let vId = item.variantId;
      if (!vId) {
        // Fallback: fetch product to get its first variant ID
        try {
          const prodRes: any = await medusaClient.get(`/store/products/${item.productId}`, { headers: authHeaders });
          const product = prodRes.product || prodRes;
          if (product?.variants?.length > 0) {
            vId = product.variants[0].id;
          }
        } catch (e) {
          console.error(`Failed to fetch product ${item.productId} variants:`, e);
        }
      }

      if (vId) {
        const lineMeta: Record<string, string> = {};
        if (item.variant?.size) lineMeta.selected_size = item.variant.size;
        if (item.variant?.color) lineMeta.selected_color = item.variant.color;
        if (item.variant?.options) {
          for (const [k, v] of Object.entries(item.variant.options)) {
            if (k && v) lineMeta[k.trim()] = v;
          }
        }
        await medusaClient.post(`/store/carts/${cartId}/line-items`, {
          variant_id: vId,
          quantity: item.quantity,
          ...(Object.keys(lineMeta).length > 0 ? { metadata: lineMeta } : {}),
        }, { headers: authHeaders }).catch(e => console.error("Medusa line item error:", e));
      } else {
        console.error(`Skipping item ${item.name} because variantId could not be resolved.`);
      }
    }

    // Update Cart with shipping details
    const finalEmail = customerEmail || data.shippingAddress.email || `whatsapp_${data.shippingAddress.phone}@magicofit.local`;
    const deliveryMethod = data.deliveryMethod === "pickup" ? "pickup" : "delivery";
    const isBeniSuefFreeDelivery =
      deliveryMethod === "delivery" && data.shippingAddress.city === "بني سويف";

    await medusaClient.post(`/store/carts/${cartId}`, {
      email: finalEmail,
      metadata: {
        delivery_method: deliveryMethod,
        free_beni_suef_delivery: isBeniSuefFreeDelivery,
      },
      shipping_address: {
        first_name: data.shippingAddress.fullName,
        last_name: ".",
        phone: data.shippingAddress.phone,
        address_1:
          deliveryMethod === "pickup"
            ? "الاستلام من فرع بني سويف - بجوار قاعة القصر"
            : data.shippingAddress.address,
        city: deliveryMethod === "pickup" ? "بني سويف" : data.shippingAddress.city,
        country_code: "eg",
      },
    }, { headers: authHeaders }).catch(e => console.error("Update cart error:", e));

    // Add shipping method - match store pickup or governorate to shipping option
    try {
      const shippingOptions: any = await medusaClient.get(
        `/store/shipping-options?cart_id=${cartId}`,
        { headers: authHeaders }
      );
      const options = shippingOptions.shipping_options || shippingOptions;
      if (options && options.length > 0) {
        let selectedOption: any = null;
        if (deliveryMethod === "pickup") {
          selectedOption =
            options.find(
              (opt: any) =>
                opt.type?.code === "store-pickup" ||
                String(opt.name || "").toLowerCase().includes("pickup") ||
                String(opt.name || "").includes("الاستلام") ||
                Number(opt.amount) === 0
            ) || options[0];
      } else {
        // Try to find the shipping option matching the selected governorate by code
        const shippingOptionCode = GOVERNORATE_TO_SHIPPING_CODE[data.shippingAddress.city];
        selectedOption = options.find((opt: any) =>
          shippingOptionCode && opt.type?.code === shippingOptionCode
        );
        if (!selectedOption && isBeniSuefFreeDelivery) {
          selectedOption = options.find(
            (opt: any) =>
              opt.type?.code === "beni-suef" ||
              String(opt.name || "").includes("بني سويف")
          );
        }
        if (!selectedOption) {
          selectedOption =
            options.find(
              (opt: any) =>
                opt.type?.code !== "store-pickup" &&
                !String(opt.name || "").toLowerCase().includes("pickup") &&
                !String(opt.name || "").includes("الاستلام")
            ) || options[0];
        }
      }
        await medusaClient.post(`/store/carts/${cartId}/shipping-methods`, {
          option_id: selectedOption.id,
        }, { headers: authHeaders });
      }
    } catch (e) {
      console.error("Shipping method error:", e);
    }

    // Create payment collection and initialize payment session (Medusa v2 flow)
    try {
      const pcRes: any = await medusaClient.post(`/store/payment-collections`, {
        cart_id: cartId,
      }, { headers: authHeaders });
      const pcId = pcRes.payment_collection?.id;
      if (pcId) {
        await medusaClient.post(`/store/payment-collections/${pcId}/payment-sessions`, {
          provider_id: "pp_system_default",
        }, { headers: authHeaders });
      }
    } catch (e) {
      console.error("Payment collection/session error:", e);
    }

    // Complete the cart to create a real order in Medusa
    let orderId: string | null = null;
    let cartSummary: { subtotal: number; tax: number; shipping: number; total: number; currency_code: string } | null = null;
    try {
      // Fetch final cart state for tax/total info
      try {
        const finalCart: any = await medusaClient.get(`/store/carts/${cartId}`, { headers: authHeaders });
        const fc = finalCart.cart || finalCart;
        if (fc) {
          cartSummary = {
            subtotal: fc.subtotal || 0,
            tax: fc.tax_total || fc.tax || 0,
            shipping: fc.shipping_total || fc.shipping || 0,
            total: fc.total || 0,
            currency_code: fc.currency_code || "egp",
          };
        }
      } catch {
        // Continue without summary
      }

      console.log("=== COMPLETING CART ===");
      console.log("Cart ID:", cartId);

      const completeRes: any = await medusaClient.post(`/store/carts/${cartId}/complete`, {}, { headers: authHeaders });
      console.log("=== COMPLETE RESPONSE ===");
      console.log(JSON.stringify(completeRes, null, 2));

      if (completeRes?.order?.id) {
        orderId = completeRes.order.id;
        console.log("✅ Order created in Medusa:", orderId);
      } else if (completeRes?.type === "order" && completeRes?.order) {
        orderId = completeRes.order.id;
        console.log("✅ Order created in Medusa:", orderId);
      } else if (completeRes?.type === "cart") {
        console.error("❌ Cart not completed - still a cart:", completeRes.cart?.id);
        console.error("Cart state:", completeRes.cart);
      } else {
        console.warn("⚠️ Unknown response:", JSON.stringify(completeRes).slice(0, 500));
      }
      if (!orderId) {
        return {
          success: false,
          cartId,
          orderId: null,
          cartSummary,
          error: "Order could not be completed on server",
        };
      }
    } catch (completeError: any) {
      console.error("❌ Cart completion error:", completeError);
      console.error("Error details:", completeError?.response?.data || completeError?.message);
      return {
        success: false,
        cartId: cartId,
        orderId: null,
        cartSummary,
        error: "Cart completion failed: " + (completeError?.message || "Unknown error"),
      };
    }

    let confirmToken: string | null = null;
    if (typeof orderId === "string" && orderId.startsWith("order_")) {
      try {
        const linkRes: any = await medusaClient.post(
          `/store/order-confirmation/link`,
          {
            order_id: orderId,
            phone: data.shippingAddress.phone,
          },
          { headers: authHeaders }
        );
        if (typeof linkRes?.token === "string") {
          confirmToken = linkRes.token;
        }
      } catch (tokenErr) {
        console.warn("Could not pre-generate order confirmation token:", tokenErr);
      }
    }

    return { success: true, cartId: cartId, orderId, confirmToken, cartSummary };
  } catch (error) {
    console.error("Direct Order Error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Order failed",
      orderId: null,
    };
  }
}
