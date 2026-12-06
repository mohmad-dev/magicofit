"use client";

import { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatPrice } from "@/lib/utils";
import {
  CheckCircle2,
  XCircle,
  Truck,
  Store,
  Copy,
  Check,
  Upload,
  Trash2,
  MessageCircle,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface OrderItemSummary {
  id: string;
  title: string;
  quantity: number;
  unit_price: number;
  total: number;
}

interface ConfirmationOrder {
  id: string;
  display_id: number;
  created_at: string;
  customer_name: string;
  city: string;
  address: string;
  items: OrderItemSummary[];
  subtotal: number;
  shipping_total: number;
  total: number;
  currency_code: string;
  is_store_pickup: boolean;
  is_beni_suef_free?: boolean;
  confirmation_status: "pending" | "confirmed" | "cancelled";
  shipping_payment_method: string | null;
  transfer_reference: string | null;
  receipt_url: string | null;
  confirmed_at: string | null;
  customer_note: string | null;
}

const BACKEND_URL = (
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
).replace(/\/$/, "");
const PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

export default function OrderConfirmPage() {
  const params = useParams();
  const locale = useLocale();
  const isAr = locale === "ar";
  const token = String(params?.token || "");

  const [order, setOrder] = useState<ConfirmationOrder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<"instapay" | "vodafone_cash">("instapay");
  const [transferReference, setTransferReference] = useState("");
  const [note, setNote] = useState("");
  const [receiptBase64, setReceiptBase64] = useState<string | null>(null);
  const [receiptFilename, setReceiptFilename] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) {
      setLoadError(isAr ? "رابط التأكيد غير صالح." : "Invalid confirmation link.");
      setIsLoading(false);
      return;
    }

    let active = true;
    async function fetchSummary() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(
          `${BACKEND_URL}/store/order-confirmation/${encodeURIComponent(token)}`,
          {
            cache: "no-store",
            headers: {
              ...(PUBLISHABLE_KEY ? { "x-publishable-api-key": PUBLISHABLE_KEY } : {}),
            },
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.order) {
          throw new Error(
            data?.message ||
              (isAr ? "تعذر العثور على الطلب أو الرابط غير صحيح." : "Order not found or invalid link.")
          );
        }
        if (active) {
          setOrder(data.order);
        }
      } catch (err: any) {
        if (active) {
          setLoadError(
            err?.message ||
              (isAr ? "حدث خطأ أثناء تحميل بيانات الطلب." : "Failed to load order details.")
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    fetchSummary();
    return () => {
      active = false;
    };
  }, [token, isAr]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setReceiptError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      setReceiptError(
        isAr ? "يرجى اختيار صورة بصيغة JPG أو PNG أو WEBP فقط." : "Please select a JPG, PNG, or WEBP image."
      );
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setReceiptError(
        isAr ? "الحد الأقصى لحجم صورة الإيصال هو 5 ميجابايت." : "Maximum receipt image size is 5MB."
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setReceiptBase64(reader.result);
        setReceiptFilename(file.name);
      }
    };
    reader.onerror = () => {
      setReceiptError(isAr ? "تعذر قراءة الصورة، يرجى المحاولة مجدداً." : "Failed to read image file.");
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitDecision = async (action: "confirm" | "cancel") => {
    if (!order) return;
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const payload =
        action === "confirm"
          ? {
              action: "confirm",
              payment_method: order.is_store_pickup
                ? "store_pickup"
                : isBeniSuefFree || order.shipping_total === 0
                ? "free_delivery"
                : paymentMethod,
              transfer_reference: transferReference.trim() || undefined,
              receipt_image_base64: receiptBase64 || undefined,
              receipt_filename: receiptFilename || undefined,
              note: note.trim() || undefined,
            }
          : {
              action: "cancel",
              note: note.trim() || undefined,
            };

      const res = await fetch(
        `${BACKEND_URL}/store/order-confirmation/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(PUBLISHABLE_KEY ? { "x-publishable-api-key": PUBLISHABLE_KEY } : {}),
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.message ||
            (isAr ? "تعذر إرسال التحديث، يرجى المحاولة مرة أخرى." : "Failed to submit confirmation.")
        );
      }

      setOrder((prev) =>
        prev
          ? {
              ...prev,
              confirmation_status: data.confirmation_status,
              receipt_url: data.receipt_url || prev.receipt_url,
              confirmed_at: data.confirmed_at || new Date().toISOString(),
              shipping_payment_method:
                action === "confirm"
                  ? prev.is_store_pickup
                    ? "store_pickup"
                    : paymentMethod
                  : prev.shipping_payment_method,
              transfer_reference: transferReference.trim() || prev.transfer_reference,
              customer_note: note.trim() || prev.customer_note,
            }
          : prev
      );
      setConfirmingCancel(false);
    } catch (err: any) {
      setSubmitError(
        err?.message || (isAr ? "حدث خطأ غير متوقع." : "An unexpected error occurred.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[70vh] bg-white flex flex-col items-center justify-center px-4 py-16">
        <Loader2 className="h-8 w-8 animate-spin text-[#0F1115] mb-3" />
        <p className="text-sm font-medium text-[#525252]">
          {isAr ? "جاري تحميل تفاصيل الطلب..." : "Loading order details..."}
        </p>
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <div className="min-h-[70vh] bg-white flex flex-col items-center justify-center px-4 py-16 text-center">
        <div className="h-16 w-16 rounded-full bg-red-50 flex items-center justify-center mb-4">
          <AlertCircle className="h-8 w-8 text-red-600" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-[#111318] mb-2">
          {isAr ? "تعذر فتح رابط الطلب" : "Unable to Load Order"}
        </h1>
        <p className="text-sm text-[#525252] max-w-md mb-6">{loadError}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/shop"
            className="min-h-[44px] px-6 rounded-full bg-[#0F1115] text-white text-sm font-bold inline-flex items-center justify-center hover:bg-[#D9480F] transition-colors"
          >
            {isAr ? "العودة للمتجر" : "Back to Shop"}
          </Link>
          <a
            href="https://wa.me/201009784410"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-6 rounded-full bg-[#F5F5F5] text-[#111318] text-sm font-bold inline-flex items-center gap-2 hover:bg-neutral-200 transition-colors"
          >
            <MessageCircle className="h-4 w-4 text-[#25D366]" />
            <span>{isAr ? "تواصل عبر واتساب" : "WhatsApp Support"}</span>
          </a>
        </div>
      </div>
    );
  }

  const isBeniSuefFree =
    Boolean(order.is_beni_suef_free) ||
    (!order.is_store_pickup &&
      order.shipping_total === 0 &&
      /بني سويف|بنى سويف|beni.?suef/i.test(order.city || ""));
  const requiresShippingTransfer = !order.is_store_pickup && !isBeniSuefFree && order.shipping_total > 0;

  return (
    <div className="bg-white min-h-screen py-8 md:py-12">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 space-y-6">
        {/* Header Summary */}
        <div className="rounded-2xl border border-[#EAEAEA] bg-[#F5F5F5] p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-xs font-bold text-[#525252] uppercase rtl:tracking-normal tracking-wider">
                {isAr ? "الماجيكو للرياضة — تأكيد الطلب" : "MagicOFit — Order Confirmation"}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#111318] mt-1">
                {isAr ? `طلب رقم #${order.display_id}` : `Order #${order.display_id}`}
              </h1>
              {order.customer_name && (
                <p className="text-sm text-[#525252] mt-1">
                  {isAr ? `أهلاً يا ${order.customer_name}` : `Hello ${order.customer_name}`}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 rounded-full bg-white border border-[#EAEAEA] px-3.5 py-1.5 text-xs font-bold text-[#111318]">
              {order.is_store_pickup ? (
                <>
                  <Store className="h-4 w-4 text-emerald-700" />
                  <span>{isAr ? "استلام من فرع بني سويف" : "Beni Suef Branch Pickup"}</span>
                </>
              ) : (
                <>
                  <Truck className="h-4 w-4 text-[#D9480F]" />
                  <span>{order.city || (isAr ? "توصيل منزلي" : "Home Delivery")}</span>
                </>
              )}
            </div>
          </div>

          {/* Items & Real Shipping Summary */}
          <div className="mt-5 pt-4 border-t border-[#EAEAEA] space-y-2.5 text-sm">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3">
                <span className="text-[#111318] font-medium">
                  {item.title} × <span className="font-latin tabular-nums">{item.quantity}</span>
                </span>
                <span className="font-latin font-bold text-[#111318] tabular-nums">
                  {formatPrice(item.total || item.unit_price * item.quantity)}
                </span>
              </div>
            ))}

            <div className="border-t border-[#EAEAEA] pt-2.5 space-y-1.5">
              <div className="flex justify-between text-[#525252]">
                <span>{isAr ? "قيمة المنتجات" : "Subtotal"}</span>
                <span className="font-latin tabular-nums">{formatPrice(order.subtotal)}</span>
              </div>
              <div className="flex justify-between font-bold text-[#111318]">
                <span>
                  {order.is_store_pickup
                    ? isAr
                      ? "الاستلام من فرع بني سويف"
                      : "Branch Pickup"
                    : isAr
                    ? `مصاريف الشحن (${order.city || "المحافظة"})`
                    : "Shipping Fee"}
                </span>
                <span className="font-latin tabular-nums text-[#D9480F]">
                  {order.shipping_total > 0
                    ? formatPrice(order.shipping_total)
                    : isAr
                    ? "مجاناً (0 ج.م.)"
                    : "Free (0 EGP)"}
                </span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#111318] pt-1 border-t border-[#EAEAEA]">
                <span>{isAr ? "الإجمالي الكلي" : "Total"}</span>
                <span className="font-latin tabular-nums">{formatPrice(order.total)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Already Confirmed State */}
        {order.confirmation_status === "confirmed" && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-700 flex-shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-xl font-extrabold text-emerald-950">
                  {isAr ? "تم تأكيد طلبك بنجاح!" : "Your Order is Confirmed!"}
                </h2>
                <p className="text-sm text-emerald-900 mt-1 leading-relaxed">
                  {order.is_store_pickup
                    ? isAr
                      ? "تم تسجيل طلبك كاستلام من فرع بني سويف (بجوار قاعة القصر). سيتواصل معك فريق المتجر لتأكيد جاهزية الطلب للاستلام."
                      : "Your order is confirmed for Beni Suef branch pickup. Our team will message you when it's ready."
                    : isBeniSuefFree
                    ? isAr
                      ? "تم تأكيد طلبك للتوصيل والمعاينة المجانية داخل بني سويف (0 ج.م. مصاريف شحن). سيتواصل معك فريق المتجر لتنسيق موعد التسليم."
                      : "Your order is confirmed for free delivery & inspection in Beni Suef (0 EGP shipping). Our team will reach out shortly."
                    : isAr
                    ? "وصل تأكيدك وبيانات الشحن إلى لوحة المتجر وتم إشعار صاحب المتجر للتواصل معك والبدء في التجهيز."
                    : "Your confirmation and shipping details have been recorded. The store owner has been notified and will reach out shortly."}
                </p>
              </div>
            </div>

            {order.transfer_reference && (
              <p className="text-sm text-emerald-950 bg-white/80 rounded-lg px-3.5 py-2 border border-emerald-200">
                <span className="font-semibold">{isAr ? "رقم العملية / المرجع: " : "Reference: "}</span>
                <span className="font-latin font-bold">{order.transfer_reference}</span>
              </p>
            )}

            {order.receipt_url && (
              <div>
                <p className="text-xs font-bold text-emerald-900 mb-2">
                  {isAr ? "الإيصال المرفق:" : "Uploaded Receipt:"}
                </p>
                <a href={order.receipt_url} target="_blank" rel="noopener noreferrer">
                  <img
                    src={order.receipt_url}
                    alt="Uploaded shipping receipt"
                    className="max-h-56 rounded-xl border border-emerald-200 bg-white object-contain"
                  />
                </a>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={`https://wa.me/201009784410?text=${encodeURIComponent(
                  `أهلاً، تم تأكيد الأوردر رقم #${order.display_id}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-5 rounded-full bg-[#0F1115] text-white text-sm font-bold inline-flex items-center gap-2 hover:bg-[#1E9E52] transition-colors"
              >
                <MessageCircle className="h-4 w-4 text-[#25D366]" />
                <span>{isAr ? "تواصل مع صاحب المتجر عبر واتساب" : "Chat with Store Owner"}</span>
              </a>
              <Link
                href="/shop"
                className="min-h-[44px] px-5 rounded-full bg-white border border-emerald-300 text-emerald-950 text-sm font-bold inline-flex items-center justify-center hover:bg-emerald-100 transition-colors"
              >
                {isAr ? "مواصلة التسوق" : "Continue Shopping"}
              </Link>
            </div>
          </div>
        )}

        {/* Cancelled State */}
        {order.confirmation_status === "cancelled" && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <XCircle className="h-7 w-7 text-red-600 flex-shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-xl font-extrabold text-red-950">
                  {isAr ? "تم تسجيل إلغاء الطلب" : "Order Cancellation Recorded"}
                </h2>
                <p className="text-sm text-red-900 mt-1">
                  {isAr
                    ? "تم إشعار صاحب المتجر بإلغاء الطلب. لو ألغيته بالخطأ أو عندك استفسار تواصل معنا على واتساب."
                    : "The store owner has been notified. If you have questions, reach us on WhatsApp."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/shop"
                className="min-h-[44px] px-5 rounded-full bg-[#0F1115] text-white text-sm font-bold inline-flex items-center justify-center hover:bg-[#D9480F] transition-colors"
              >
                {isAr ? "العودة للمتجر" : "Return to Shop"}
              </Link>
              <a
                href="https://wa.me/201009784410"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-5 rounded-full bg-white border border-red-200 text-[#111318] text-sm font-bold inline-flex items-center gap-2 hover:bg-neutral-100 transition-colors"
              >
                <MessageCircle className="h-4 w-4 text-[#25D366]" />
                <span>{isAr ? "واتساب المتجر" : "Store WhatsApp"}</span>
              </a>
            </div>
          </div>
        )}

        {/* Pending Confirmation Form */}
        {order.confirmation_status === "pending" && (
          <div className="rounded-2xl border border-[#EAEAEA] bg-white p-5 sm:p-6 space-y-6">
            {requiresShippingTransfer ? (
              <>
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#111318]">
                    {isAr
                      ? `خطوة 1: تحويل مصاريف الشحن (${order.shipping_total} ج.م.)`
                      : `Step 1: Transfer Shipping Fee (${order.shipping_total} EGP)`}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#525252] mt-1">
                    {isAr
                      ? "يرجى تحويل قيمة الشحن على أحد الحسابين التاليين لتأكيد جدية الطلب وبدء التجهيز، بينما يُدفع باقي ثمن المنتجات عند الاستلام."
                      : "Please transfer only the shipping fee via InstaPay or Vodafone Cash to confirm your order; product balance is paid on delivery."}
                  </p>
                </div>

                {/* InstaPay & Vodafone Cash Copy Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#EAEAEA] bg-[#F5F5F5] p-4 flex flex-col justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-[#525252]">
                        {isAr ? "إنستا باي (InstaPay)" : "InstaPay"}
                      </span>
                      <p dir="ltr" className="font-latin text-lg font-extrabold text-[#111318] mt-1">
                        01148161968
                      </p>
                      <p className="text-xs text-[#525252]">محمد حامد محمد ابوالخير</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy("instapay", "01148161968")}
                      className="min-h-[38px] w-full rounded-lg bg-white border border-[#EAEAEA] text-xs font-bold text-[#111318] inline-flex items-center justify-center gap-1.5 hover:bg-neutral-100 transition-colors cursor-pointer"
                    >
                      {copiedKey === "instapay" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{isAr ? "تم نسخ الرقم" : "Copied"}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{isAr ? "نسخ رقم إنستا باي" : "Copy Number"}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#EAEAEA] bg-[#F5F5F5] p-4 flex flex-col justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-[#525252]">
                        {isAr ? "فودافون كاش (Vodafone Cash)" : "Vodafone Cash"}
                      </span>
                      <p dir="ltr" className="font-latin text-lg font-extrabold text-[#111318] mt-1">
                        01009784410
                      </p>
                      <p className="text-xs text-[#525252]">
                        {isAr ? "الماجيكو للرياضة" : "MagicOFit"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy("vfcash", "01009784410")}
                      className="min-h-[38px] w-full rounded-lg bg-white border border-[#EAEAEA] text-xs font-bold text-[#111318] inline-flex items-center justify-center gap-1.5 hover:bg-neutral-100 transition-colors cursor-pointer"
                    >
                      {copiedKey === "vfcash" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{isAr ? "تم نسخ الرقم" : "Copied"}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>{isAr ? "نسخ رقم فودافون كاش" : "Copy Number"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Payment Method Select */}
                <div>
                  <label className="block text-sm font-bold text-[#111318] mb-2">
                    {isAr ? "وسيلة التحويل المستخدمة" : "Transfer Method Used"}
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      { id: "instapay" as const, label: isAr ? "إنستا باي" : "InstaPay" },
                      { id: "vodafone_cash" as const, label: isAr ? "فودافون كاش" : "Vodafone Cash" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPaymentMethod(opt.id)}
                        className={`min-h-[44px] rounded-xl border-2 text-sm font-bold transition-colors cursor-pointer ${
                          paymentMethod === opt.id
                            ? "border-[#0F1115] bg-[#0F1115] text-white"
                            : "border-[#EAEAEA] bg-white text-[#111318] hover:border-neutral-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Transfer Reference */}
                <div>
                  <label htmlFor="transferRef" className="block text-sm font-bold text-[#111318] mb-1.5">
                    {isAr ? "رقم المرجع أو الرقم المحوّل منه" : "Transfer Reference or Sender Number"}
                  </label>
                  <input
                    id="transferRef"
                    type="text"
                    value={transferReference}
                    onChange={(e) => setTransferReference(e.target.value)}
                    placeholder={isAr ? "مثال: 010xxxxxxxx أو رقم العملية" : "e.g., 010xxxxxxxx or reference ID"}
                    className="w-full min-h-[44px] rounded-xl border border-neutral-300 px-4 py-2.5 text-sm focus:border-[#0F1115] focus:outline-none"
                  />
                </div>

                {/* Receipt Upload */}
                <div>
                  <label className="block text-sm font-bold text-[#111318] mb-1.5">
                    {isAr ? "صورة إيصال التحويل (اختياري أو مفضل للسرعة)" : "Transfer Receipt Screenshot (Optional)"}
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {!receiptBase64 ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full min-h-[96px] rounded-xl border-2 border-dashed border-neutral-300 hover:border-[#0F1115] bg-[#F5F5F5] flex flex-col items-center justify-center gap-1.5 p-4 text-center transition-colors cursor-pointer"
                    >
                      <Upload className="h-5 w-5 text-[#525252]" />
                      <span className="text-sm font-bold text-[#111318]">
                        {isAr ? "اضغط لاختيار صورة الإيصال" : "Tap to upload receipt screenshot"}
                      </span>
                      <span className="text-xs text-[#525252]">JPG, PNG, WEBP (max 5MB)</span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-[#EAEAEA] bg-[#F5F5F5] p-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={receiptBase64}
                          alt="Receipt preview"
                          className="h-16 w-16 rounded-lg object-cover border border-neutral-200 flex-shrink-0"
                        />
                        <p className="text-xs font-medium text-[#111318] truncate">{receiptFilename}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReceiptBase64(null);
                          setReceiptFilename(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="h-10 w-10 rounded-lg text-red-600 hover:bg-red-50 flex items-center justify-center flex-shrink-0 cursor-pointer"
                        aria-label={isAr ? "إزالة الصورة" : "Remove image"}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  {receiptError && <p className="text-xs text-red-600 mt-1.5">{receiptError}</p>}
                </div>
              </>
            ) : (
              <div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#111318]">
                  {order.is_store_pickup
                    ? isAr
                      ? "تأكيد حجز الاستلام من فرع بني سويف"
                      : "Confirm Beni Suef Store Pickup"
                    : isBeniSuefFree
                    ? isAr
                      ? "تأكيد التوصيل والمعاينة المجانية (بني سويف)"
                      : "Confirm Free Delivery & Inspection (Beni Suef)"
                    : isAr
                    ? "تأكيد الطلب مجاناً"
                    : "Confirm Free Shipping Order"}
                </h2>
                <p className="text-sm text-[#525252] mt-1">
                  {order.is_store_pickup
                    ? isAr
                      ? "الاستلام من الفرع مجاني تماماً (0 ج.م. شحن). اضغط تأكيد الأوردر ليبدأ تجهيزه ونتواصل معك فور جهوزه."
                      : "Branch pickup is free (0 EGP). Confirm below so we prepare your order."
                    : isBeniSuefFree
                    ? isAr
                      ? "التوصيل والمعاينة داخل بني سويف مجاناً بالكامل (0 ج.م.) بدون أي تحويل مسبق. اضغط تأكيد الأوردر لنبدأ التجهيز ونتواصل معك للتسليم."
                      : "Delivery & inspection inside Beni Suef is completely free (0 EGP). Confirm below to schedule delivery."
                    : isAr
                    ? "شحن هذا الطلب مجاني! اضغط تأكيد الأوردر لنبدأ التجهيز ونتواصل معك مباشرة."
                    : "Shipping is free! Confirm your order below to start preparation."}
                </p>
              </div>
            )}

            {/* Optional Note */}
            <div>
              <label htmlFor="customerNote" className="block text-sm font-bold text-[#111318] mb-1.5">
                {isAr ? "ملاحظة إضافية (اختياري)" : "Additional Note (Optional)"}
              </label>
              <textarea
                id="customerNote"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isAr ? "أي تفاصيل تخص التوصيل أو المقاس..." : "Any delivery or sizing note..."}
                className="w-full rounded-xl border border-neutral-300 px-4 py-2.5 text-sm focus:border-[#0F1115] focus:outline-none"
              />
            </div>

            {submitError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 font-medium">
                {submitError}
              </div>
            )}

            {/* Primary Actions: Confirm or Cancel */}
            <div className="space-y-3 pt-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSubmitDecision("confirm")}
                className="w-full min-h-[50px] rounded-full bg-[#0F1115] hover:bg-[#D9480F] text-white text-sm sm:text-base font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-[#E5C573]" />
                )}
                <span>
                  {requiresShippingTransfer
                    ? isAr
                      ? "تأكيد الأوردر وإرسال بيانات الشحن"
                      : "Confirm Order & Send Shipping Proof"
                    : isAr
                    ? "تأكيد الأوردر"
                    : "Confirm Order"}
                </span>
              </button>

              {!confirmingCancel ? (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmingCancel(true)}
                  className="w-full min-h-[44px] rounded-full border border-neutral-300 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-[#525252] text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" />
                  <span>{isAr ? "إلغاء الأوردر" : "Cancel Order"}</span>
                </button>
              ) : (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3">
                  <p className="text-sm font-bold text-red-900">
                    {isAr ? "هل أنت متأكد من رغبتك في إلغاء هذا الطلب؟" : "Are you sure you want to cancel this order?"}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleSubmitDecision("cancel")}
                      className="flex-1 min-h-[44px] rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                    >
                      {isAr ? "نعم، إلغاء الطلب" : "Yes, Cancel"}
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setConfirmingCancel(false)}
                      className="flex-1 min-h-[44px] rounded-full bg-white border border-neutral-300 text-[#111318] text-sm font-bold cursor-pointer"
                    >
                      {isAr ? "تراجع" : "Go Back"}
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 text-center">
                <a
                  href={`https://wa.me/201009784410?text=${encodeURIComponent(
                    `استفسار بخصوص الأوردر #${order.display_id}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#525252] hover:text-[#111318] transition-colors"
                >
                  <MessageCircle className="h-4 w-4 text-[#25D366]" />
                  <span>{isAr ? "هل لديك استفسار؟ تواصل مع صاحب المتجر عبر واتساب" : "Questions? Chat with us on WhatsApp"}</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
