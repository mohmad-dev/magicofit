import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { useEffect } from "react";

declare global {
  interface Window {
    __magicofitHideRegionPriceColumnInstalled?: boolean;
  }
}

function hideRegionPriceColumns() {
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

      // Hide the optional region override column ("Price Egypt" / "السعر Egypt")
      // so admins only see and edit the primary "Price EGP" column.
      if (/\begypt\b/i.test(label) && !/\begp\b/i.test(label)) {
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
}

const HideRegionPriceColumnWidget = () => {
  useEffect(() => {
    if (typeof window === "undefined") return;

    hideRegionPriceColumns();

    if (window.__magicofitHideRegionPriceColumnInstalled) return;
    window.__magicofitHideRegionPriceColumnInstalled = true;

    let rafId = 0;
    const scheduleHide = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        hideRegionPriceColumns();
      });
    };

    const observer = new MutationObserver(scheduleHide);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }, []);

  return null;
};

export const config = defineWidgetConfig({
  zone: [
    "product.list.before",
    "product.details.before",
    "product_variant.details.before",
  ],
});

export default HideRegionPriceColumnWidget;
