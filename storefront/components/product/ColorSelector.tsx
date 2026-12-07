"use client";

import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

// Map common English and Arabic color names to hex values for swatch display
const COLOR_HEX_MAP: Record<string, string> = {
  red: "#EF4444",
  blue: "#3B82F6",
  green: "#22C55E",
  yellow: "#EAB308",
  black: "#111318",
  white: "#FFFFFF",
  grey: "#6B7280",
  gray: "#6B7280",
  pink: "#EC4899",
  purple: "#A855F7",
  orange: "#F97316",
  brown: "#92400E",
  beige: "#D2B48C",
  navy: "#1E3A5F",
  teal: "#14B8A6",
  gold: "#D4A017",
  silver: "#C0C0C0",
  khaki: "#C3B091",
  olive: "#808000",
  maroon: "#800000",
  coral: "#FF7F50",
  turquoise: "#40E0D0",
  burgundy: "#800020",
  ivory: "#FFFFF0",
  neon: "#CCFF00",
  lime: "#84CC16",
  sky: "#38BDF8",
  cyan: "#06B6D4",
  "أحمر": "#EF4444",
  "احمر": "#EF4444",
  "أزرق": "#3B82F6",
  "ازرق": "#3B82F6",
  "أخضر": "#22C55E",
  "اخضر": "#22C55E",
  "أصفر": "#EAB308",
  "اصفر": "#EAB308",
  "أسود": "#111318",
  "اسود": "#111318",
  "أبيض": "#FFFFFF",
  "ابيض": "#FFFFFF",
  "رمادي": "#6B7280",
  "رصاصي": "#6B7280",
  "سيلفر": "#C0C0C0",
  "فضي": "#C0C0C0",
  "وردي": "#EC4899",
  "بينك": "#EC4899",
  "كشمير": "#D8829D",
  "بنفسجي": "#A855F7",
  "موف": "#A855F7",
  "برتقالي": "#F97316",
  "اورانج": "#F97316",
  "بني": "#92400E",
  "بيج": "#D2B48C",
  "كحلي": "#1E3A5F",
  "ذهبي": "#D4A017",
  "فسفوري": "#CCFF00",
  "نيون": "#CCFF00",
  "زيتي": "#556B2F",
  "نبيتي": "#800020",
  "عنابي": "#800020",
  "سماوي": "#38BDF8",
  "لبني": "#60A5FA",
  "تركواز": "#40E0D0",
  "بترولي": "#0F5E63",
};

function getColorHex(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.startsWith("#") || trimmed.startsWith("rgb")) return trimmed;
  return COLOR_HEX_MAP[trimmed.toLowerCase()] ?? COLOR_HEX_MAP[trimmed] ?? null;
}

interface ColorSelectorProps {
  colors: Array<{ name: string; value: string }>;
  selectedColor?: string;
  onSelect: (color: string) => void;
  availableColors?: string[];
  label?: string;
}

export default function ColorSelector({
  colors,
  selectedColor,
  onSelect,
  availableColors,
  label,
}: ColorSelectorProps) {
  const t = useTranslations("product");
  return (
    <div className="space-y-2.5">
      <label className="block text-sm font-bold text-neutral-900 uppercase tracking-wide">
        {label || t("color")}
      </label>
      <div className="flex flex-wrap gap-2.5">
        {colors.map((color) => {
          const isAvailable = !availableColors || availableColors.includes(color.name);
          const isSelected = selectedColor === color.name;
          const hexColor = getColorHex(color.value);

          return (
            <button
              key={color.name}
              type="button"
              onClick={() => isAvailable && onSelect(color.name)}
              disabled={!isAvailable}
              aria-pressed={isSelected}
              className={cn(
                "min-h-[44px] inline-flex items-center gap-2 rounded-lg border-2 px-3.5 py-2 text-sm font-semibold transition-all",
                isSelected
                  ? "border-primary-600 bg-primary-600 text-white shadow-xs cursor-pointer"
                  : isAvailable
                  ? "border-neutral-300 bg-white text-neutral-900 hover:border-primary-600 hover:text-primary-600 cursor-pointer"
                  : "border-neutral-200 bg-neutral-100 text-neutral-400 opacity-55 cursor-not-allowed line-through"
              )}
              title={color.name}
            >
              {hexColor && (
                <span
                  className={cn(
                    "h-4 w-4 rounded-full border flex-shrink-0",
                    isSelected ? "border-white/80" : "border-neutral-300"
                  )}
                  style={{ backgroundColor: hexColor }}
                />
              )}
              <span>{color.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
