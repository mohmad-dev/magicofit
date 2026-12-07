"use client";

import { notFound, useRouter, useParams } from "next/navigation";
import Breadcrumb from "@/components/layout/Breadcrumb";
import { useCartStore } from "@/stores/cart-store";
import { useWishlistStore } from "@/stores/wishlist-store";
import { useUIStore } from "@/stores/ui-store";
import { useTranslations } from "next-intl";
import ProductGallery from "@/components/product/ProductGallery";
import SizeSelector from "@/components/product/SizeSelector";
import ColorSelector from "@/components/product/ColorSelector";
import AddToCartButton from "@/components/product/AddToCartButton";
import CompleteTheLook from "@/components/product/CompleteTheLook";
import RelatedProductsCarousel from "@/components/product/RelatedProductsCarousel";
import ProductTabs from "@/components/product/ProductTabs";
import SizeGuideModal from "@/components/product/SizeGuideModal";
import { formatPrice, getVariantOptionValue, cn } from "@/lib/utils";
import { useState, useEffect } from "react";
import { Truck, RotateCcw, Package, Check, Minus, Plus, Ruler } from "lucide-react";
import { motion } from "framer-motion";
import { getProductByHandle, getProducts, getRegions } from "@/lib/store-api";
import type { MedusaProduct } from "@/lib/types/medusa";

export default function ProductPage() {
  const isSizeOptionTitle = (title?: string) => {
    const normalized = (title || "").trim().toLowerCase();
    return ["size", "sizes", "المقاس", "مقاس", "المقاسات", "مقاسات"].includes(normalized);
  };
  const isColorOptionTitle = (title?: string) => {
    const normalized = (title || "").trim().toLowerCase();
    return [
      "color",
      "colour",
      "colors",
      "colours",
      "اللون",
      "لون",
      "الألوان",
      "الالوان",
      "الوان",
    ].includes(normalized);
  };
  const isDefaultOption = (opt: { values?: Array<{ value?: string }> }) => {
    if (!opt.values || opt.values.length === 0) return true;
    return opt.values.every(
      (v) =>
        v.value?.toLowerCase().includes("default") ||
        v.value === "Default Title" ||
        v.value === "Default option"
    );
  };

  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const addToWishlist = useWishlistStore((state) => state.addItem);
  const removeFromWishlist = useWishlistStore((state) => state.removeItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const openCart = useUIStore((state) => state.openCart);
  const t = useTranslations("product");
  const tCommon = useTranslations("common");
  
  const [selectedSize, setSelectedSize] = useState<string | undefined>(undefined);
  const [selectedColor, setSelectedColor] = useState<string | undefined>(undefined);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [isScrolled, setIsScrolled] = useState(false);
  const [product, setProduct] = useState<MedusaProduct | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [relatedProducts, setRelatedProducts] = useState<any[]>([]);

  const params = useParams();
  const handle = params.handle as string;
  
  // Fetch product by handle
  useEffect(() => {
    async function fetchProduct() {
      if (!handle) return;
      
      try {
        setIsLoading(true);
        // Try to fetch region for pricing, but don't block product fetch if it fails
        let regionId: string | undefined;
        try {
          const regions = await getRegions();
          const egyptRegion = regions.find(r => r.currency_code === 'egp') || regions[0];
          regionId = egyptRegion?.id;
        } catch (regionError) {
          console.warn('Failed to fetch regions, proceeding without region:', regionError);
        }
        
        const productData = await getProductByHandle(handle, regionId);
        setProduct(productData);
        
        // Set default selected options from first in-stock variant (fallback to first option value)
        if (productData.options && productData.options.length > 0) {
          const variantsList = productData.variants || [];
          const isInStockVar = (v: any) =>
            v?.manage_inventory !== true ||
            v?.allow_backorder === true ||
            (typeof v?.inventory_quantity === "number" ? v.inventory_quantity > 0 : true);
          const defaultVariant = variantsList.find(isInStockVar) || variantsList[0];

          const initialOpts: Record<string, string> = {};
          productData.options.forEach((opt) => {
            if (isDefaultOption(opt)) return;
            const fromVariant = defaultVariant
              ? getVariantOptionValue(defaultVariant.options, opt.title)
              : undefined;
            const chosenValue = fromVariant || opt.values?.[0]?.value;
            if (!chosenValue) return;

            if (isSizeOptionTitle(opt.title)) {
              setSelectedSize(chosenValue);
            } else if (isColorOptionTitle(opt.title)) {
              setSelectedColor(chosenValue);
            } else {
              initialOpts[opt.title] = chosenValue;
            }
          });
          setSelectedOptions(initialOpts);
        }
      } catch (err) {
        console.error('Error fetching product:', err);
        setProduct(null);
      } finally {
        setIsLoading(false);
      }
    }
    fetchProduct();
  }, [handle]);

  // Add to recently viewed + fetch related products
  useEffect(() => {
    if (product) {
      // Fetch related products from same category
      const currentProductId = product.id;
      async function fetchRelated() {
        try {
          const categoryId = product!.categories?.[0]?.id;
          if (!categoryId) return;
          let regionId: string | undefined;
          try {
            const regions = await getRegions();
            const egyptRegion = regions.find(r => r.currency_code === 'egp') || regions[0];
            regionId = egyptRegion?.id;
          } catch {}
          if (!regionId) {
            regionId = process.env.NEXT_PUBLIC_MEDUSA_REGION_ID || undefined;
          }
          const data = await getProducts({ limit: 10, category_id: [categoryId], region_id: regionId });
          const transformed = data.products
            .filter((p: MedusaProduct) => p.id !== currentProductId)
            .map((p: MedusaProduct) => {
              const v = p.variants?.[0];
              const img = p.thumbnail || p.images?.[0]?.url || '/placeholder-product.png';
              const pPrice = v?.calculated_price ? v.calculated_price.calculated_amount : (v?.prices?.[0]?.amount ? v.prices[0].amount : 0);
              const origPrice = v?.calculated_price?.original_amount ? v.calculated_price.original_amount : undefined;
              return { id: p.id, handle: p.handle || '', name: p.title || '', price: pPrice, originalPrice: origPrice, image: img, inStock: true };
            });
          setRelatedProducts(transformed);
        } catch (e) {
          console.warn('Failed to fetch related products:', e);
        }
      }
      fetchRelated();
    }
  }, [product]);

  // Handle scroll for sticky bar
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 400);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (isLoading) {
    return (
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-4 md:py-8">
        <div className="animate-pulse">
          {/* Breadcrumb skeleton */}
          <div className="h-6 w-48 bg-neutral-200 rounded mb-6"></div>
          
          <div className="grid grid-cols-1 gap-6 lg:gap-12 lg:grid-cols-2 mt-4">
            {/* Gallery skeleton */}
            <div className="space-y-4">
              <div className="aspect-square bg-neutral-200 rounded-xl"></div>
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="aspect-square bg-neutral-200 rounded-lg"></div>
                ))}
              </div>
            </div>
            
            {/* Product info skeleton */}
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="h-4 w-32 bg-neutral-200 rounded"></div>
                <div className="h-8 w-3/4 bg-neutral-200 rounded"></div>
                <div className="h-4 w-1/2 bg-neutral-200 rounded"></div>
              </div>
              
              <div className="space-y-3">
                <div className="h-10 w-1/3 bg-neutral-200 rounded"></div>
                <div className="h-8 w-1/4 bg-neutral-200 rounded"></div>
              </div>
              
              <div className="space-y-4">
                <div className="h-6 w-24 bg-neutral-200 rounded"></div>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-12 w-12 bg-neutral-200 rounded-lg"></div>
                  ))}
                </div>
              </div>
              
              <div className="space-y-3">
                <div className="h-6 w-20 bg-neutral-200 rounded"></div>
                <div className="flex gap-4">
                  <div className="h-12 w-12 bg-neutral-200 rounded-lg"></div>
                  <div className="h-12 w-16 bg-neutral-200 rounded-lg"></div>
                  <div className="h-12 w-12 bg-neutral-200 rounded-lg"></div>
                </div>
              </div>
              
              <div className="space-y-3">
                <div className="h-6 w-16 bg-neutral-200 rounded"></div>
                <div className="h-14 w-full bg-neutral-200 rounded-xl"></div>
                <div className="h-14 w-full bg-neutral-200 rounded-xl"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    notFound();
  }

  const sizeOptionTitle =
    product.options?.find((o) => !isDefaultOption(o) && isSizeOptionTitle(o.title))?.title ||
    "Size";
  const colorOptionTitle =
    product.options?.find((o) => !isDefaultOption(o) && isColorOptionTitle(o.title))?.title ||
    "Color";

  // Find matching variant based on ALL selected options (when product has a variant matrix)
  const selectedVariant = product.variants?.find((v) => {
    const vSize = getVariantOptionValue(v.options, sizeOptionTitle);
    const vColor = getVariantOptionValue(v.options, colorOptionTitle);
    const sizeMatch = !selectedSize || !vSize || vSize === selectedSize;
    const colorMatch = !selectedColor || !vColor || vColor === selectedColor;
    const otherMatch = Object.entries(selectedOptions).every(([title, value]) => {
      if (isSizeOptionTitle(title) || isColorOptionTitle(title)) return true;
      const vOpt = getVariantOptionValue(v.options, title);
      return !vOpt || vOpt === value;
    });
    return sizeMatch && colorMatch && otherMatch;
  });

  // Use first variant price for all options (fixed price for product)
  const firstVariant = product.variants?.[0];

  const getPrice = (variant: any) => {
    if (variant?.calculated_price) {
      return variant.calculated_price.calculated_amount;
    }
    if (variant?.prices && variant.prices.length > 0) {
      return variant.prices[0].amount;
    }
    return 0;
  };

  const getOriginalPrice = (variant: any) => {
    if (variant?.calculated_price?.original_amount) {
      return variant.calculated_price.original_amount;
    }
    if (variant?.prices && variant.prices.length > 1) {
      return variant.prices[1].amount;
    }
    return 0;
  };

  // Always use first variant price (fixed price for all options)
  const price = getPrice(firstVariant);
  const originalPrice = getOriginalPrice(firstVariant);

  const isVariantInStock = (v: any) =>
    v?.manage_inventory !== true ||
    v?.allow_backorder === true ||
    (typeof v?.inventory_quantity === "number" ? v.inventory_quantity > 0 : true);

  const activeVariant = selectedVariant || firstVariant;
  const inventoryQuantity = activeVariant?.inventory_quantity ?? 0;
  const manageInventory = activeVariant?.manage_inventory;
  const allowBackorder = activeVariant?.allow_backorder;
  const selectedInStock = activeVariant ? isVariantInStock(activeVariant) : true;
  const maxQuantity =
    manageInventory !== false && !allowBackorder && inventoryQuantity > 0
      ? inventoryQuantity
      : 99;
  const clampedQuantity = Math.min(quantity, maxQuantity);

  // Calculate discount from compare_at_price (originalPrice)
  const discount = originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;

  const breadcrumbItems = [
    { label: tCommon("home"), href: "/" },
    { label: tCommon("shop"), href: "/shop" },
    { label: product.categories?.[0]?.name || tCommon("shop"), href: `/shop/${product.categories?.[0]?.handle}` },
    { label: product.title, href: `/products/${product.handle}` },
  ];

  const extraSelectedOptions = Object.keys(selectedOptions).length > 0 ? selectedOptions : undefined;

  const handleAddToCart = (productId: string) => {
    if (!selectedInStock) return;
    addItem({
      productId,
      name: product.title || "",
      image: product.thumbnail || "",
      price: price,
      quantity: clampedQuantity,
      variant: {
        size: selectedSize,
        color: selectedColor,
        options: extraSelectedOptions,
      },
      variantId: activeVariant?.id,
    });
    openCart();
  };

  const handleBuyNow = () => {
    const variantToUse = activeVariant;
    if (!variantToUse || !selectedInStock) return;

    addItem({
      productId: product.id,
      name: product.title || "",
      image: product.thumbnail || "",
      price: price,
      quantity: clampedQuantity,
      variant: {
        size: selectedSize,
        color: selectedColor,
        options: extraSelectedOptions,
      },
      variantId: variantToUse.id,
    });

    router.push("/checkout");
  };

  return (
    <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-4 md:py-8">
      {/* Breadcrumb */}
      <Breadcrumb items={breadcrumbItems} />

      <div className="grid grid-cols-1 gap-6 lg:gap-12 lg:grid-cols-2 mt-4">
        {/* Product Gallery */}
        <div className="space-y-4">
          <ProductGallery
            images={product.images?.map((img, idx) => ({ ...img, id: img.id || idx.toString() })) || []}
            alt={product.title || ""}
            discount={discount}
          />
        </div>

        {/* Product Info */}
        <div className="space-y-8">
          {/* Title & Brand */}
          <div className="space-y-3">
            {product.metadata?.brand && (
              <p className="text-xs text-primary-600 font-bold uppercase tracking-widest">{product.metadata?.brand}</p>
            )}
            <h1 className="font-outfit text-2xl md:text-3xl lg:text-4xl font-extrabold text-neutral-900 uppercase tracking-tight leading-tight">{product.title}</h1>
            {product.subtitle && (
              <p className="text-base md:text-lg text-neutral-500 leading-relaxed">{product.subtitle}</p>
            )}
          </div>

          {/* Price */}
          <div className="flex items-baseline flex-wrap gap-3">
            <span className="text-3xl md:text-4xl font-extrabold text-neutral-900 tracking-tight">
              {formatPrice(price)}
            </span>
            {originalPrice && originalPrice > price && (
              <>
                <span className="text-lg md:text-xl text-neutral-400 line-through">
                  {formatPrice(originalPrice)}
                </span>
                <span className="px-3 py-1.5 bg-red-50 text-red-600 text-xs font-bold rounded-full border border-red-100">
                  خصم {Math.round(((originalPrice - price) / originalPrice) * 100)}%
                </span>
              </>
            )}
          </div>

          {/* Variant Selectors - Dynamic for ALL product options (English & Arabic) */}
          <div className="space-y-4">
            {product.options?.filter((o) => !isDefaultOption(o)).map((option) => {
              const isSize = isSizeOptionTitle(option.title);
              const isColor = isColorOptionTitle(option.title);
              const selectedValue = isSize
                ? selectedSize
                : isColor
                ? selectedColor
                : selectedOptions[option.title];

              const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
              // Only restrict option availability if variants actually carry values for this option.
              // If the owner added options without creating a variant matrix, keep all values enabled.
              const matchingVariantValues = hasVariants
                ? (product.variants!
                    .map((v) => getVariantOptionValue(v.options, option.title))
                    .filter(Boolean) as string[])
                : [];
              const finalAvailableValues =
                hasVariants && matchingVariantValues.length > 0
                  ? (product.variants!
                      .filter((v) => isVariantInStock(v))
                      .map((v) => getVariantOptionValue(v.options, option.title))
                      .filter(Boolean) as string[])
                  : undefined;

              const onSelect = (val: string) => {
                if (isSize) setSelectedSize(val);
                else if (isColor) setSelectedColor(val);
                else setSelectedOptions((prev) => ({ ...prev, [option.title]: val }));

                // Sync sibling options only when variants actually define a matrix for this option
                if (hasVariants && matchingVariantValues.length > 0) {
                  const nextSize = isSize ? val : selectedSize;
                  const nextColor = isColor ? val : selectedColor;
                  const exactCombo = product.variants!.find(
                    (v) =>
                      (!nextSize ||
                        !getVariantOptionValue(v.options, sizeOptionTitle) ||
                        getVariantOptionValue(v.options, sizeOptionTitle) === nextSize) &&
                      (!nextColor ||
                        !getVariantOptionValue(v.options, colorOptionTitle) ||
                        getVariantOptionValue(v.options, colorOptionTitle) === nextColor) &&
                      isVariantInStock(v)
                  );
                  if (!exactCombo) {
                    const fallbackMatch =
                      product.variants!.find(
                        (v) =>
                          getVariantOptionValue(v.options, option.title) === val &&
                          isVariantInStock(v)
                      ) ||
                      product.variants!.find(
                        (v) => getVariantOptionValue(v.options, option.title) === val
                      );
                    if (fallbackMatch) {
                      const matchedSize = getVariantOptionValue(
                        fallbackMatch.options,
                        sizeOptionTitle
                      );
                      const matchedColor = getVariantOptionValue(
                        fallbackMatch.options,
                        colorOptionTitle
                      );
                      if (matchedSize && !isSize) setSelectedSize(matchedSize);
                      if (matchedColor && !isColor) setSelectedColor(matchedColor);
                    }
                  }
                }
              };

              if (isColor) {
                return (
                  <ColorSelector
                    key={option.id}
                    colors={option.values.map((v) => ({ name: v.value, value: v.value }))}
                    selectedColor={selectedValue}
                    onSelect={onSelect}
                    availableColors={finalAvailableValues}
                    label={option.title.trim()}
                  />
                );
              }

              if (isSize) {
                return (
                  <div key={option.id}>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-bold text-neutral-900 uppercase tracking-wide">{option.title.trim() || t("size")}</label>
                      <button type="button" onClick={() => setIsSizeGuideOpen(true)} className="flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700 font-medium underline cursor-pointer">
                        <Ruler className="h-3.5 w-3.5" />
                        {t("sizeGuide")}
                      </button>
                    </div>
                    <SizeSelector
                      sizes={option.values.map((v) => v.value)}
                      selectedSize={selectedValue}
                      onSelect={onSelect}
                      availableSizes={finalAvailableValues}
                    />
                  </div>
                );
              }

              // Generic option selector (Fabric, Material, etc.)
              return (
                <div key={option.id}>
                  <label className="text-sm font-bold text-neutral-900 uppercase tracking-wide mb-2 block">{option.title.trim()}</label>
                  <div className="flex flex-wrap gap-2">
                    {option.values.map((v) => {
                      const isAvailable = !finalAvailableValues || finalAvailableValues.includes(v.value);
                      const isSelected = selectedValue === v.value;
                      return (
                        <button
                          key={v.id || v.value}
                          type="button"
                          onClick={() => isAvailable && onSelect(v.value)}
                          disabled={!isAvailable}
                          className={cn(
                            "min-h-[44px] px-4 py-2 rounded-lg border-2 text-sm font-semibold transition-all",
                            isSelected
                              ? "border-primary-600 bg-primary-600 text-white cursor-pointer"
                              : isAvailable
                              ? "border-neutral-300 bg-white text-neutral-900 hover:border-primary-600 hover:text-primary-600 cursor-pointer"
                              : "border-neutral-200 bg-neutral-50 text-neutral-400 cursor-not-allowed"
                          )}
                        >
                          {v.value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quantity */}
          <div className="space-y-3">
            <label className="text-sm font-bold text-neutral-900 uppercase tracking-wide">{t("quantity")}</label>
            <div className="flex items-center gap-4">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                type="button"
                disabled={!selectedInStock || clampedQuantity <= 1}
                onClick={() => setQuantity(Math.max(1, clampedQuantity - 1))}
                className="w-12 h-12 rounded-xl border-2 border-neutral-200 hover:border-primary-600 hover:bg-primary-50 flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Minus className="w-5 h-5 text-neutral-600" />
              </motion.button>
              <span className="w-16 text-center text-2xl font-bold text-neutral-900">{clampedQuantity}</span>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                type="button"
                disabled={!selectedInStock || clampedQuantity >= maxQuantity}
                onClick={() => setQuantity(Math.min(maxQuantity, clampedQuantity + 1))}
                className="w-12 h-12 rounded-xl border-2 border-neutral-200 hover:border-primary-600 hover:bg-primary-50 flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-5 h-5 text-neutral-600" />
              </motion.button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-4">
            <AddToCartButton
              productId={product.id}
              name={product.title || ""}
              image={product.thumbnail || ""}
              price={price}
              productVariant={{
                size: selectedSize,
                color: selectedColor,
              }}
              variantId={activeVariant?.id}
              inStock={selectedInStock}
              quantity={clampedQuantity}
              fullWidth
              size="lg"
            />
            
            <button
              type="button"
              disabled={!selectedInStock}
              onClick={handleBuyNow}
              className="w-full h-14 bg-neutral-900 text-white font-bold rounded-xl hover:bg-neutral-800 transition-all shadow-lg hover:shadow-xl uppercase tracking-wide flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t("buyNow")}
            </button>
          </div>

          {/* Add to Wishlist Button */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              if (!product) return;
              const productId = product.id;
              if (wishlistItems.some((item) => item.productId === productId)) {
                removeFromWishlist(productId);
              } else {
                addToWishlist({
                  productId,
                  handle: product.handle || '',
                  name: product.title || '',
                  image: product.thumbnail || product.images?.[0]?.url || '/placeholder-product.png',
                  price: selectedSize && selectedColor ? 0 : (product.variants?.[0]?.calculated_price?.calculated_amount || 0),
                  variant: {
                    size: selectedSize,
                    color: selectedColor,
                  },
                });
              }
            }}
            className={`w-full h-12 border-2 font-bold rounded-lg transition-colors uppercase tracking-wide text-sm ${
              wishlistItems.some((item) => item.productId === (product?.id || ''))
                ? 'border-red-500 text-red-500 hover:bg-red-50'
                : 'border-primary-600 text-primary-600 hover:bg-primary-50'
            }`}
          >
            {wishlistItems.some((item) => item.productId === (product?.id || '')) ? tCommon('remove') : t("addToWishlist")}
          </motion.button>

          {/* Trust Badges */}
          <div className="space-y-3 pt-6 border-t border-neutral-100">
            <div className="flex items-center gap-3 text-sm text-neutral-600 py-2">
              <div className="w-8 h-8 rounded-full bg-primary-50 flex items-center justify-center flex-shrink-0">
                <Truck className="w-4 h-4 text-primary-600" />
              </div>
              <span>{t("freeShippingOver")}</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-neutral-600 py-2">
              <div className="w-8 h-8 rounded-full bg-primary-50 flex items-center justify-center flex-shrink-0">
                <RotateCcw className="w-4 h-4 text-primary-600" />
              </div>
              <span>{t("freeReturns")}</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-neutral-600 py-2">
              <div className="w-8 h-8 rounded-full bg-primary-50 flex items-center justify-center flex-shrink-0">
                <Package className="w-4 h-4 text-primary-600" />
              </div>
              <span>{t("estimatedDelivery")}</span>
            </div>
          </div>

          {/* Product Details Tabs */}
          <div className="pt-6">
            <ProductTabs
              tabs={[
                {
                  id: "description",
                  label: t("description"),
                  content: (
                    <div className="space-y-6">
                      <p className="text-neutral-600 leading-relaxed">{product.description}</p>
                      
                      {/* Dynamic Features from metadata */}
                      {product.metadata?.features && Array.isArray(product.metadata.features) && product.metadata.features.length > 0 && (
                        <div>
                          <h4 className="font-bold text-neutral-900 mb-4 uppercase tracking-wide">{t("keyFeatures")}</h4>
                          <ul className="space-y-3">
                            {(product.metadata.features as string[]).map((feature, idx) => (
                              <li key={idx} className="flex items-start gap-3">
                                <Check className="w-5 h-5 text-primary-600 flex-shrink-0 mt-0.5" />
                                <span className="text-neutral-600">{feature}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Dynamic Specifications */}
                      <div>
                        <h4 className="font-bold text-neutral-900 mb-4 uppercase tracking-wide">{t("specifications")}</h4>
                        <div className="border border-neutral-200 rounded-xl overflow-hidden">
                          <table className="w-full">
                            <tbody className="divide-y divide-neutral-100">
                              {product.material && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">{t("material")}</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.material}</td>
                                </tr>
                              )}
                              {product.weight && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">{t("weight")}</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.weight}g</td>
                                </tr>
                              )}
                              {product.metadata?.terrain && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">{t("terrain")}</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.metadata.terrain as string}</td>
                                </tr>
                              )}
                              {product.metadata?.cushioning && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">{t("cushioning")}</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.metadata.cushioning as string}</td>
                                </tr>
                              )}
                              {product.metadata?.drop && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">{t("drop")}</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.metadata.drop as string}</td>
                                </tr>
                              )}
                              {/* Additional dynamic specs from metadata */}
                              {product.metadata?.fit && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">القصة</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.metadata.fit as string}</td>
                                </tr>
                              )}
                              {product.metadata?.country && (
                                <tr className="hover:bg-neutral-50">
                                  <td className="py-3 px-4 font-medium text-neutral-900 bg-neutral-50/50">بلد المنشأ</td>
                                  <td className="py-3 px-4 text-neutral-600">{product.metadata.country as string}</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ),
                },
                {
                  id: "care",
                  label: "العناية",
                  content: (
                    <div className="space-y-4">
                      {product.metadata?.careInstructions ? (
                        <div className="space-y-3">
                          {(product.metadata.careInstructions as string[]).map((instruction, idx) => (
                            <div key={idx} className="flex items-start gap-3 p-3 bg-neutral-50 rounded-lg">
                              <Check className="w-5 h-5 text-primary-600 flex-shrink-0 mt-0.5" />
                              <span className="text-neutral-600">{instruction}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                          <div className="flex flex-col items-center p-4 bg-neutral-50 rounded-xl text-center">
                            <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center mb-3">
                              <span className="text-2xl">🧺</span>
                            </div>
                            <span className="text-sm font-medium text-neutral-900">غسيل آلي</span>
                            <span className="text-xs text-neutral-500 mt-1">درجة حرارة 30°</span>
                          </div>
                          <div className="flex flex-col items-center p-4 bg-neutral-50 rounded-xl text-center">
                            <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center mb-3">
                              <span className="text-2xl">☀️</span>
                            </div>
                            <span className="text-sm font-medium text-neutral-900">تجفيف بالهواء</span>
                            <span className="text-xs text-neutral-500 mt-1">في الظل</span>
                          </div>
                          <div className="flex flex-col items-center p-4 bg-neutral-50 rounded-xl text-center">
                            <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center mb-3">
                              <span className="text-2xl">🚫</span>
                            </div>
                            <span className="text-sm font-medium text-neutral-900">لا تبيض</span>
                            <span className="text-xs text-neutral-500 mt-1">تجنب الكلور</span>
                          </div>
                          <div className="flex flex-col items-center p-4 bg-neutral-50 rounded-xl text-center">
                            <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center mb-3">
                              <span className="text-2xl">⚡</span>
                            </div>
                            <span className="text-sm font-medium text-neutral-900">كوي خفيف</span>
                            <span className="text-xs text-neutral-500 mt-1">درجة حرارة منخفضة</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  id: "shipping",
                  label: t("shippingReturns"),
                  content: (
                    <div className="space-y-4">
                      <div className="flex items-start gap-4 p-4 bg-neutral-50 rounded-xl">
                        <div className="w-12 h-12 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                          <Truck className="w-6 h-6 text-primary-600" />
                        </div>
                        <div>
                          <h4 className="font-bold text-neutral-900 mb-1">{t("freeShippingTitle")}</h4>
                          <p className="text-neutral-600 text-sm">{t("freeShippingDesc")}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-4 p-4 bg-neutral-50 rounded-xl">
                        <div className="w-12 h-12 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                          <RotateCcw className="w-6 h-6 text-primary-600" />
                        </div>
                        <div>
                          <h4 className="font-bold text-neutral-900 mb-1">{t("returnsTitle")}</h4>
                          <p className="text-neutral-600 text-sm">{t("returnsDesc")}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-4 p-4 bg-neutral-50 rounded-xl">
                        <div className="w-12 h-12 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                          <Package className="w-6 h-6 text-primary-600" />
                        </div>
                        <div>
                          <h4 className="font-bold text-neutral-900 mb-1">{t("fastDeliveryTitle")}</h4>
                          <p className="text-neutral-600 text-sm">{t("fastDeliveryDesc")}</p>
                        </div>
                      </div>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Divider */}
      <div className="mt-10 pt-6 border-t border-neutral-100">
        {/* Related Products */}
        <div className="mt-10">
          <RelatedProductsCarousel
            products={relatedProducts}
          />
        </div>

        {/* Complete the Look */}
        <div className="mt-10">
          <CompleteTheLook
            products={relatedProducts.slice(0, 8)}
          />
        </div>
      </div>

      {/* Sticky Add-to-Cart Bar - Mobile only */}
      {isScrolled && selectedVariant && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-neutral-200 shadow-2xl z-50 py-3 px-4 lg:hidden safe-bottom">
          <div className="flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <h3 className="font-outfit font-bold text-sm text-neutral-900 truncate">{product.title}</h3>
              <p className="text-xs text-neutral-500">
                {selectedSize && `${t("size")}: ${selectedSize}`}
                {selectedColor && `${selectedSize ? " | " : ""}${selectedColor}`}
                {" | "}
                <span className="font-bold text-neutral-900">{formatPrice(price)}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={!selectedInStock}
              onClick={() => handleAddToCart(product.id)}
              className="flex-none px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white font-bold text-sm rounded-lg transition-colors uppercase tracking-wide disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {selectedInStock ? t("addToCart") : t("unavailable")}
            </button>
          </div>
        </div>
      )}

      {/* Size Guide Modal */}
      <SizeGuideModal isOpen={isSizeGuideOpen} onClose={() => setIsSizeGuideOpen(false)} category={product.options?.some(o => o.title === "Size") ? "clothing" : "shoes"} />
    </div>
  );
}
