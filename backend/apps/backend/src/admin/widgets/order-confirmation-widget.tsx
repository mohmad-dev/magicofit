import { useState, useEffect } from "react";
import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Container, Heading, Badge, Button, Text } from "@medusajs/ui";

function normalizeEgyptPhone(input?: string | null): string | null {
  const digits = (input || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("0020")) return digits.slice(2);
  if (digits.startsWith("20")) return digits;
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  if (digits.startsWith("1") && digits.length === 10) return `20${digits}`;
  return digits;
}

const OrderConfirmationWidget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const meta = (data.metadata || {}) as Record<string, any>;
  const [status, setStatus] = useState<string>(meta.confirmation_status || "pending");
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setStatus((data.metadata as Record<string, any> | null)?.confirmation_status || "pending");
  }, [data.metadata]);

  const deliveryMethod = meta.delivery_method === "pickup" ||
    String(data.shipping_methods?.[0]?.name || "").toLowerCase().includes("pickup") ||
    String(data.shipping_methods?.[0]?.name || "").includes("الاستلام")
    ? "pickup"
    : "delivery";

  const shippingAmount =
    deliveryMethod === "pickup"
      ? 0
      : Number(meta.shipping_deposit_amount ?? data.shipping_total ?? data.shipping_methods?.[0]?.amount ?? 0);

  const paymentMethod: string | undefined = meta.shipping_payment_method;
  const transferRef: string | undefined = meta.transfer_reference;
  const receiptUrl: string | undefined = meta.receipt_url;
  const customerNote: string | undefined = meta.customer_note;
  const confirmedAt: string | undefined = meta.confirmed_at;

  const phoneRaw = data.shipping_address?.phone;
  const normalizedPhone = normalizeEgyptPhone(phoneRaw);

  const paymentLabel =
    paymentMethod === "instapay"
      ? "إنستا باي (InstaPay)"
      : paymentMethod === "vodafone_cash"
      ? "فودافون كاش (Vodafone Cash)"
      : paymentMethod === "store_pickup"
      ? "استلام من فرع بني سويف"
      : paymentMethod === "free_delivery"
      ? "توصيل ومعاينة مجانية (بني سويف)"
      : paymentMethod === "whatsapp_confirmed"
      ? "تأكيد عبر أزرار واتساب"
      : "-";

  const handleStatusChange = async (nextStatus: "confirmed" | "pending" | "cancelled") => {
    setIsUpdating(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/admin/orders/${data.id}/confirmation-status`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to update confirmation status");
      }
      setStatus(nextStatus);
    } catch (e: any) {
      setErrorMsg(e?.message || "Update failed");
    } finally {
      setIsUpdating(false);
    }
  };

  const statusBadge =
    status === "confirmed" ? (
      <Badge color="green">✅ مؤكد من العميل</Badge>
    ) : status === "cancelled" ? (
      <Badge color="red">❌ ملغي من العميل</Badge>
    ) : (
      <Badge color="orange">⏳ بانتظار التأكيد ودفع الشحن</Badge>
    );

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-2 px-6 py-4">
        <Heading level="h2" className="text-sm font-semibold">
          تأكيد العميل ومصاريف الشحن
        </Heading>
        {statusBadge}
      </div>

      <div className="flex flex-col gap-3 px-6 py-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <Text size="small" className="text-ui-fg-subtle">
            نوع التسليم
          </Text>
          <Text size="small" className="font-medium">
            {deliveryMethod === "pickup"
              ? "🏪 استلام من فرع بني سويف (مجاناً)"
              : `🚚 توصيل — ${data.shipping_address?.city || "-"}`}
          </Text>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Text size="small" className="text-ui-fg-subtle">
            مصاريف الشحن الفعلية
          </Text>
          <Text size="small" className="font-semibold">
            {shippingAmount} ج.م.
          </Text>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Text size="small" className="text-ui-fg-subtle">
            وسيلة الدفع / التأكيد
          </Text>
          <Text size="small" className="font-medium">
            {paymentLabel}
          </Text>
        </div>

        {transferRef && (
          <div className="flex items-center justify-between gap-2">
            <Text size="small" className="text-ui-fg-subtle">
              رقم العملية / المحول منه
            </Text>
            <Text size="small" className="font-mono font-semibold">
              {transferRef}
            </Text>
          </div>
        )}

        {confirmedAt && (
          <div className="flex items-center justify-between gap-2">
            <Text size="small" className="text-ui-fg-subtle">
              وقت التأكيد
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              {new Date(confirmedAt).toLocaleString()}
            </Text>
          </div>
        )}

        {customerNote && (
          <div className="rounded-md bg-ui-bg-subtle p-2.5">
            <Text size="xsmall" className="text-ui-fg-subtle block mb-0.5">
              ملاحظة العميل:
            </Text>
            <Text size="small">{customerNote}</Text>
          </div>
        )}

        {receiptUrl && (
          <div className="pt-1">
            <Text size="xsmall" className="text-ui-fg-subtle block mb-1.5">
              صورة إيصال تحويل الشحن:
            </Text>
            <a
              href={receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block overflow-hidden rounded-lg border border-ui-border-base hover:opacity-90 transition-opacity"
            >
              <img
                src={receiptUrl}
                alt="Shipping payment receipt"
                className="max-h-48 w-full object-contain bg-ui-bg-subtle"
              />
            </a>
          </div>
        )}

        {errorMsg && (
          <Text size="xsmall" className="text-ui-fg-error">
            {errorMsg}
          </Text>
        )}

        <div className="flex flex-col gap-2 pt-2">
          {normalizedPhone && (
            <a
              href={`https://wa.me/${normalizedPhone}?text=${encodeURIComponent(
                `أهلاً بك بخصوص طلبك #${data.display_id || data.id} من الماجيكو للرياضة`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 w-full items-center justify-center rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
            >
              تواصل مع العميل عبر واتساب ({phoneRaw})
            </a>
          )}

          <div className="flex items-center gap-2">
            {status !== "confirmed" && (
              <Button
                variant="secondary"
                size="small"
                className="flex-1"
                isLoading={isUpdating}
                onClick={() => handleStatusChange("confirmed")}
              >
                تأكيد الطلب يدوياً
              </Button>
            )}
            {status !== "pending" && (
              <Button
                variant="transparent"
                size="small"
                className="flex-1"
                isLoading={isUpdating}
                onClick={() => handleStatusChange("pending")}
              >
                إعادة للانتظار
              </Button>
            )}
          </div>
        </div>
      </div>
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "order.details.side.before",
});

export default OrderConfirmationWidget;
