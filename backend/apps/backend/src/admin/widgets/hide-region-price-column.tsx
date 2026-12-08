import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { useEffect } from "react";

declare global {
  interface Window {
    __magicofitAdminSimplifierInstalled?: boolean;
  }
}

const STYLE_ELEMENT_ID = "magicofit-admin-simplifier-style";

function normalizeLabel(raw: string): string {
  return raw
    .replace(/[\u064b-\u065f\u0670]/g, "") // strip Arabic tashkeel/diacritics
    .replace(/\((optional|خياري|اختياري)\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function shouldHideGridColumn(rawLabel: string): boolean {
  const label = normalizeLabel(rawLabel);
  if (!label) return false;

  // Always keep primary EGP price column
  if (/\begp\b/i.test(label)) return false;

  // Hide optional Egypt region price column & any other non-EGP price column
  if (/\begypt\b/i.test(label)) return true;
  if (/^(price|السعر)\s+(eur|usd|gbp|europe)/i.test(label)) return true;

  // Hide SKU & all inventory-related columns (English & Arabic)
  return (
    /^sku$/i.test(label) ||
    /manage[d]?\s*inventory/i.test(label) ||
    /allow\s*backorder/i.test(label) ||
    /inventory\s*kit/i.test(label) ||
    /المخزون\s*المدار/.test(label) ||
    /ادارة\s*المخزون|إدارة\s*المخزون/.test(label) ||
    /السماح\s*بالطلب/.test(label) ||
    /مجموعة\s*المخزون|حزمة\s*المخزون/.test(label)
  );
}

const HIDDEN_TABLE_HEADER_EXACT = new Set([
  "inventory",
  "sku",
  "المخزون",
]);

const HIDDEN_SWITCH_FIELD_PATTERNS = [
  /^manage[d]?\s*inventory/i,
  /^allow\s*backorder/i,
  /^إدارة\s*المخزون|^ادارة\s*المخزون|^المخزون\s*المدار/,
  /^السماح\s*بالطلب/,
];

// Non-essential fields hidden on Product Create/Edit to keep only Title, Description, Media, Category/Collection & Price EGP
const HIDDEN_PRODUCT_FORM_LABELS = [
  /^subtitle$/i,
  /^handle$/i,
  /^material$/i,
  /^discountable$/i,
  /^type$/i,
  /^tags$/i,
  /^shipping\s*profile$/i,
  /^sales\s*channels$/i,
  /^الترجمة\s*الفرعية$/,
  /^مقبض$/,
  /^مادة$/,
  /^قابل\s*للخصم$/,
  /^النوع$/,
  /^العلامات$/,
  /^عنوان\s*الشحن$/,
  /^قنوات\s*البيع$/,
];

function injectGlobalAdminStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    /* Hide Inventory & Reservations links in sidebar */
    aside nav div.px-3:has(a[href="/app/inventory"]),
    aside div.px-3:has(> div > a[href="/app/inventory"]),
    aside div.px-3:has(a[href^="/app/inventory"]),
    aside a[href="/app/inventory"],
    aside a[href^="/app/inventory/"],
    aside a[href="/app/reservations"],
    aside a[href^="/app/reservations/"] {
      display: none !important;
    }
  `;
  document.head.appendChild(style);
}

function hideEnclosingFormField(labelEl: HTMLElement) {
  let candidate: HTMLElement | null = labelEl.parentElement;
  for (let depth = 0; depth < 4 && candidate; depth++) {
    const tag = candidate.tagName;
    if (tag === "FORM" || candidate.querySelector("form")) break;
    const labelsInside = candidate.querySelectorAll("label").length;
    const hasControl = Boolean(
      candidate.querySelector(
        'input, textarea, select, button[role="switch"], button[role="combobox"], [role="combobox"]'
      )
    );
    // Stop at the tightest single-field wrapper (avoid hiding multi-field grid rows)
    if (labelsInside === 1 && hasControl) {
      // If it's a card-like Discountable box, step up one if parent also has only 1 label
      const parent = candidate.parentElement;
      if (
        parent &&
        parent.tagName !== "FORM" &&
        !parent.querySelector("form") &&
        parent.querySelectorAll("label").length === 1 &&
        parent.className.includes("shadow-elevation")
      ) {
        parent.style.display = "none";
      } else {
        candidate.style.display = "none";
      }
      return;
    }
    candidate = candidate.parentElement;
  }
}

function simplifyAdminUI() {
  if (typeof document === "undefined") return;
  injectGlobalAdminStyles();

  // 1. Hide Sidebar Inventory & Reservations links
  document
    .querySelectorAll<HTMLAnchorElement>(
      'aside a[href="/app/inventory"], aside a[href^="/app/inventory/"], aside a[href="/app/reservations"], aside a[href^="/app/reservations/"]'
    )
    .forEach((link) => {
      const navBlock = link.closest<HTMLElement>("div.px-3");
      if (
        navBlock &&
        !navBlock.querySelector('a[href="/app/products"], a[href="/app/orders"]')
      ) {
        navBlock.style.display = "none";
      } else {
        link.style.display = "none";
      }
    });

  // 2. Hide DataGrid columns: Price Egypt, SKU, and all Inventory columns (keep Price EGP)
  const grids = document.querySelectorAll<HTMLElement>('[role="grid"]');
  grids.forEach((grid) => {
    const headers = grid.querySelectorAll<HTMLElement>(
      '[role="columnheader"][data-column-index]'
    );
    headers.forEach((header) => {
      const label = (
        header.querySelector<HTMLElement>("span[title]")?.getAttribute("title") ||
        header.textContent ||
        ""
      ).trim();

      if (shouldHideGridColumn(label)) {
        const colIdx = header.getAttribute("data-column-index");
        if (!colIdx) return;

        header.style.display = "none";
        grid
          .querySelectorAll<HTMLElement>(
            `[role="gridcell"][data-column-index="${colIdx}"]`
          )
          .forEach((cell) => {
            cell.style.display = "none";
          });
      }
    });
  });

  // 2b. Also hide those same columns from the "View / عرض" column toggle dropdown
  document
    .querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')
    .forEach((item) => {
      const text = (item.textContent || "").trim();
      if (shouldHideGridColumn(text)) {
        item.style.display = "none";
      }
    });

  // 3. Hide "Inventory" tab if shown during Product Create
  document.querySelectorAll<HTMLElement>('[role="tab"]').forEach((tab) => {
    const text = normalizeLabel(tab.textContent || "").toLowerCase();
    if (text === "inventory" || text === "المخزون") {
      tab.style.display = "none";
    }
  });

  // 4. Hide "Inventory" & "SKU" columns in Product Details Variants <table>
  document.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    const headerCells = table.querySelectorAll<HTMLTableCellElement>("thead th");
    const hiddenIndices: number[] = [];
    headerCells.forEach((th, idx) => {
      const text = normalizeLabel(th.textContent || "").toLowerCase();
      if (HIDDEN_TABLE_HEADER_EXACT.has(text)) {
        th.style.display = "none";
        hiddenIndices.push(idx);
      }
    });
    if (hiddenIndices.length > 0) {
      table.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((tr) => {
        hiddenIndices.forEach((idx) => {
          const td = tr.children.item(idx) as HTMLElement | null;
          if (td) td.style.display = "none";
        });
      });
    }
  });

  // 5. Hide Manage Inventory / Allow Backorders switches inside Variant forms
  //    AND simplify non-essential fields on Product Create/Edit modals
  const path = window.location.pathname;
  const isProductFormRoute =
    path.includes("/products/create") ||
    (path.includes("/products/") && path.endsWith("/edit"));

  document.querySelectorAll<HTMLLabelElement>("label").forEach((label) => {
    const text = normalizeLabel(label.textContent || "");
    if (!text) return;

    if (HIDDEN_SWITCH_FIELD_PATTERNS.some((rx) => rx.test(text))) {
      hideEnclosingFormField(label);
      return;
    }

    if (
      isProductFormRoute &&
      HIDDEN_PRODUCT_FORM_LABELS.some((rx) => rx.test(text))
    ) {
      hideEnclosingFormField(label);
    }
  });

  // 6. Hide Sales Channels section on Product Create Organize tab (defaults to Default Sales Channel)
  if (path.includes("/products/create")) {
    document.querySelectorAll<HTMLElement>("h2, h3, label, p").forEach((el) => {
      const text = normalizeLabel(el.textContent || "");
      if (/^(قنوات\s*البيع|sales\s*channels)$/i.test(text)) {
        const block = el.closest<HTMLElement>("div.flex.flex-col.gap-y-4, div.flex.flex-col.gap-y-2");
        if (
          block &&
          !block.querySelector("form") &&
          block.textContent &&
          block.textContent.length < 400
        ) {
          block.style.display = "none";
        }
      }
    });
  }

  // 7. Hide Variant Inventory Items / Placeholder card on Variant Details page
  if (path.includes("/variants/")) {
    document
      .querySelectorAll<HTMLElement>(".shadow-elevation-card-rest")
      .forEach((card) => {
        const headingText = Array.from(card.querySelectorAll("h1, h2, h3"))
          .map((el) => normalizeLabel(el.textContent || "").toLowerCase())
          .join(" ");
        const bodyText = normalizeLabel(card.textContent || "").toLowerCase();
        if (
          headingText.includes("inventory") ||
          headingText.includes("المخزون") ||
          bodyText.includes("doesn't have managed inventory") ||
          bodyText.includes("not managing inventory")
        ) {
          if (!card.querySelector('[data-testid], form')) {
            card.style.display = "none";
          }
        }
      });
  }
}

function installGlobalAdminSimplifier() {
  if (typeof window === "undefined") return;
  simplifyAdminUI();

  if (window.__magicofitAdminSimplifierInstalled) return;
  window.__magicofitAdminSimplifierInstalled = true;

  let rafId = 0;
  const scheduleSimplify = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      simplifyAdminUI();
    });
  };

  const observer = new MutationObserver(scheduleSimplify);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installGlobalAdminSimplifier);
  } else {
    installGlobalAdminSimplifier();
  }
}

const HideRegionPriceColumnWidget = () => {
  useEffect(() => {
    installGlobalAdminSimplifier();
  }, []);

  return null;
};

export const config = defineWidgetConfig({
  zone: [
    "login.before",
    "order.list.before",
    "order.details.before",
    "product.list.before",
    "product.details.before",
    "product_variant.details.before",
    "customer.list.before",
    "inventory_item.list.before",
  ],
});

export default HideRegionPriceColumnWidget;
