"use client";

import { Container } from "@/components/layout/Container";
import { CheckCircle2, Package, Truck, CreditCard, MapPin, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { Link as LocaleLink } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, useEffect } from "react";
import { formatPrice, getProductImageUrl } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";

interface OrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
}

interface OrderData {
  orderId: string | number;
  confirmToken?: string | null;
  deliveryMethod?: "delivery" | "pickup";
  items: OrderItem[];
  shippingAddress: {
    fullName: string;
    phone: string;
    address: string;
    city: string;
  };
  cartSummary?: {
    subtotal: number;
    tax: number;
    shipping: number;
    total: number;
    currency_code: string;
  } | null;
}

function SuccessContent() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const isAr = locale === "ar";
  const t = useTranslations("checkoutSuccess");
  const tCheckout = useTranslations("checkout");
  const orderId = searchParams.get('order_id') || Math.floor(100000 + Math.random() * 900000);

  const [orderData, setOrderData] = useState<OrderData | null>(null);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('lastOrder');
      if (stored) {
        const parsed = JSON.parse(stored);
        const paramOrderId = searchParams.get('order_id');
        if (!paramOrderId || String(parsed?.orderId) === String(paramOrderId)) {
          setOrderData(parsed);
        }
      }
    } catch {}
  }, [searchParams]);

  const items = orderData?.items || [];
  // item.price is already in pounds (divided by 100 when added to cart)
  const subtotal = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  // Keep all values in cents, formatPrice will handle dividing by 100
  const shipping = orderData?.cartSummary ? orderData.cartSummary.shipping : (subtotal >= 2000 ? 0 : 50);
  const tax = orderData?.cartSummary ? orderData.cartSummary.tax : 0;
  const discount = orderData?.cartSummary && (orderData.cartSummary as any).discount ? (orderData.cartSummary as any).discount : 0;
  const totalFromMedusa = (orderData?.cartSummary && orderData.cartSummary.total) ? orderData.cartSummary.total : 0;
  // Use Medusa total if available and greater than 0, otherwise calculate
  const total = totalFromMedusa > 0 ? totalFromMedusa : subtotal + shipping + tax - discount;
  const addr = orderData?.shippingAddress;

  return (
    <div className="max-w-4xl mx-auto py-12">
      {/* Success Header */}
      <div className="text-center mb-8">
        <CheckCircle2 className="w-20 h-20 text-[#FF4F01] mx-auto mb-4" />
        <h1 className="text-3xl md:text-4xl font-extrabold text-neutral-900 mb-3 font-outfit uppercase tracking-tighter">
          {t('title')}
        </h1>
        <p className="text-neutral-600">
          {t('subtitle', { orderId })}
        </p>
      </div>

      {orderData?.confirmToken && (
        <div className="mb-8 rounded-2xl border border-[#0F1115]/15 bg-[#F5F5F5] p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#111318]">
              {isAr
                ? "الخطوة التالية: تأكيد الطلب الآن"
                : "Next Step: Confirm Your Order Now"}
            </h2>
            <p className="text-sm text-[#525252] mt-1">
              {orderData.deliveryMethod === "pickup"
                ? isAr
                  ? "اضغط لتأكيد حجز الاستلام من فرع بني سويف (مجاناً — 0 ج.م.) مباشرة دون انتظار رسالة واتساب."
                  : "Confirm your Beni Suef branch pickup (0 EGP) immediately."
                : addr?.city === "بني سويف"
                ? isAr
                  ? "التوصيل والمعاينة مجاناً داخل بني سويف (0 ج.م.). يمكنك تأكيد الطلب الآن لبدء التجهيز فوراً."
                  : "Free delivery & inspection inside Beni Suef (0 EGP). Confirm now to start preparation."
                : isAr
                ? "يمكنك الآن تحويل مصاريف الشحن ورفع صورة الإيصال مباشرة لتأكيد طلبك وتسريع التجهيز، أو من خلال الرابط الذي سيصلك على واتساب."
                : "Transfer your shipping fee and upload the receipt now to fast-track your order confirmation."}
            </p>
          </div>
          <LocaleLink
            href={`/orders/confirm/${encodeURIComponent(orderData.confirmToken)}`}
            className="min-h-[44px] px-6 rounded-full bg-[#0F1115] hover:bg-[#D9480F] text-white text-sm font-extrabold inline-flex items-center justify-center whitespace-nowrap transition-colors"
          >
            {isAr ? "تأكيد الطلب الآن" : "Confirm Order Now"}
          </LocaleLink>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        {/* Order Summary */}
        <div className="md:col-span-2 space-y-6">
          {/* Items */}
          <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
            <h2 className="font-bold text-neutral-900 px-6 py-4 border-b border-neutral-200 uppercase tracking-wide">
              {t('orderItems')}
            </h2>
            <div className="divide-y divide-neutral-100">
              {items.map((item) => (
                <div key={item.id} className="flex items-center gap-4 p-4">
                  <div className="relative h-16 w-16 flex-shrink-0 bg-neutral-100 rounded-lg overflow-hidden">
                    <Image
                      src={getProductImageUrl(item.image)}
                      alt={item.name}
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-neutral-900 line-clamp-1">{item.name}</h3>
                    <p className="text-sm text-neutral-600">{t('qty')} {item.quantity}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-neutral-900">{formatPrice(item.price * item.quantity)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Shipping Info */}
          <div className="bg-white border border-neutral-200 rounded-xl p-6">
            <h2 className="font-bold text-neutral-900 mb-4 uppercase tracking-wide flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary-600" />
              {t('shippingInfo')}
            </h2>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <MapPin className="h-5 w-5 text-neutral-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-neutral-900">{addr?.fullName || ''}</p>
                  <p className="text-sm text-neutral-600">
                    {addr?.address || ''}
                  </p>
                  <p className="text-sm text-neutral-600">{addr?.city || ''}, Egypt</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Mail className="h-5 w-5 text-neutral-400 flex-shrink-0" />
                <p className="text-sm text-neutral-600">{tCheckout('cashOnDelivery')}</p>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-5 w-5 text-neutral-400 flex-shrink-0" />
                <p className="text-sm text-neutral-600">{addr?.phone || ''}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Order Details */}
        <div className="space-y-6">
          {/* Payment Summary */}
          <div className="bg-white border border-neutral-200 rounded-xl p-6">
            <h2 className="font-bold text-neutral-900 mb-4 uppercase tracking-wide flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-primary-600" />
              {t('paymentSummary')}
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">{t('subtotal')}</span>
                <span className="text-neutral-900">{formatPrice(subtotal)}</span>
              </div>
              {tax > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-600">{tCheckout('tax') || t('tax')}</span>
                  <span className="text-neutral-900">{formatPrice(tax)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">{t('shipping')}</span>
                <span className="text-neutral-900">{formatPrice(shipping)}</span>
              </div>
              <div className="border-t border-neutral-200 pt-3 flex justify-between font-bold text-lg">
                <span className="text-neutral-900">{t('total')}</span>
                <span className="text-primary-600">{formatPrice(total)}</span>
              </div>
            </div>
          </div>

          {/* Order Status */}
          <div className="bg-primary-50 border border-primary-100 rounded-xl p-6">
            <h2 className="font-bold text-primary-900 mb-3 flex items-center gap-2">
              <Package className="h-5 w-5" />
              {t('orderStatus')}
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-primary-800">
                <div className="w-2 h-2 rounded-full bg-primary-600" />
                <span className="font-medium">{t('statusConfirmed')}</span>
                <span className="text-primary-600 ml-auto">{t('timeNow')}</span>
              </div>
              <div className="flex items-center gap-2 text-primary-700">
                <div className="w-2 h-2 rounded-full bg-primary-400" />
                <span>{t('statusProcessing')}</span>
                <span className="text-primary-600 ml-auto">{t('time1-2days')}</span>
              </div>
              <div className="flex items-center gap-2 text-primary-700">
                <div className="w-2 h-2 rounded-full bg-primary-300" />
                <span>{t('statusShipped')}</span>
                <span className="text-primary-600 ml-auto">{t('time3-5days')}</span>
              </div>
              <div className="flex items-center gap-2 text-primary-700">
                <div className="w-2 h-2 rounded-full bg-primary-200" />
                <span>{t('statusDelivered')}</span>
                <span className="text-primary-600 ml-auto">{t('time5-7days')}</span>
              </div>
            </div>
          </div>

          {/* CTA */}
          <Link
            href="/shop"
            className="block w-full px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-lg transition-colors text-center uppercase tracking-wide"
          >
            {t('continueShopping')}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Container className="min-h-[70vh] flex items-center justify-center">
      <Suspense fallback={<div className="h-20 w-20 animate-pulse bg-neutral-200 rounded-full mx-auto" />}>
        <SuccessContent />
      </Suspense>
    </Container>
  );
}
