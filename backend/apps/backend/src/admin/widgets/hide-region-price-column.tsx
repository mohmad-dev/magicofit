import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { useEffect } from "react";

declare global {
  interface Window {
    __magicofitAdminSimplifierInstalled?: boolean;
  }
}

const STYLE_ELEMENT_ID = "magicofit-admin-simplifier-style";

const HIDDEN_GRID_HEADER_PATTERNS = [
  /manage[d]?\s*inventory/i,
  /allow\s*backorder/i,
  /inventory\s*kit/i,
  /إدارة\s*المخزون/,
  /السماح\s*بالطلب\s*المسبق/,
  /حزمة\s*المخزون/,
];

const HIDDEN_TABLE_HEADER_EXACT = new Set([
  "inventory",
  "المخزون",
]);

const HIDDEN_SWITCH_FIELD_PATTERNS = [
  /^manage[d]?\s*inventory/i,
  /^allow\s*backorder/i,
  /^إدارة\s*المخزون/,
  /^السماح\s*بالطلب\s*المسبق/,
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

function simplifyAdminUI() {
  if (typeof document === "undefined") return;
  injectGlobalAdminStyles();

  // 1. Hide Sidebar Inventory & Reservations links (safe JS fallback across browsers)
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

  // 2. Hide DataGrid columns: optional "Price Egypt" override + Inventory columns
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

      const isOptionalEgyptColumn =
        /\begypt\b/i.test(label) && !/\begp\b/i.test(label);
      const isInventoryColumn = HIDDEN_GRID_HEADER_PATTERNS.some((rx) =>
        rx.test(label)
      );

      if (isOptionalEgyptColumn || isInventoryColumn) {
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

  // 3. Hide "Inventory" tab if shown during Product Create
  document.querySelectorAll<HTMLElement>('[role="tab"]').forEach((tab) => {
    const text = (tab.textContent || "").trim().toLowerCase();
    if (text === "inventory" || text === "المخزون") {
      tab.style.display = "none";
    }
  });

  // 4. Hide "Inventory" column in Product Details Variants <table>
  document.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    const headerCells = table.querySelectorAll<HTMLTableCellElement>("thead th");
    const hiddenIndices: number[] = [];
    headerCells.forEach((th, idx) => {
      const text = (th.textContent || "").trim().toLowerCase();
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

  // 5. Hide Manage Inventory / Allow Backorders switch rows inside Variant forms
  document.querySelectorAll<HTMLLabelElement>("label").forEach((label) => {
    const text = (label.textContent || "").trim();
    if (!HIDDEN_SWITCH_FIELD_PATTERNS.some((rx) => rx.test(text))) return;

    let candidate: HTMLElement | null = label.parentElement;
    for (let depth = 0; depth < 4 && candidate; depth++) {
      const switchCount = candidate.querySelectorAll('button[role="switch"]').length;
      const hasFormTag = candidate.tagName === "FORM" || !!candidate.querySelector("form");
      if (switchCount === 1 && !hasFormTag && candidate.querySelectorAll("label").length === 1) {
        candidate.style.display = "none";
        break;
      }
      candidate = candidate.parentElement;
    }
  });

  // 6. Hide Variant Inventory Items / Placeholder card on Variant Details page
  if (window.location.pathname.includes("/variants/")) {
    document
      .querySelectorAll<HTMLElement>(".shadow-elevation-card-rest")
      .forEach((card) => {
        const headingText = Array.from(card.querySelectorAll("h1, h2, h3"))
          .map((el) => (el.textContent || "").trim().toLowerCase())
          .join(" ");
        const bodyText = (card.textContent || "").trim().toLowerCase();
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
