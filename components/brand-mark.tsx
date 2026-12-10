import { useId } from "react";

// Flowplan's mark: a solid plan on top, two layers flowing out beneath it,
// on an ultramarine tile. Keep in sync with public/icon.svg (logoSvg in
// lib/workspace-theme.ts). A workspace's accent (#277) recolours the tile and
// the glyph through --logo-* (app/globals.css .brand-mark); without one the
// attributes below are what shows.
//
// As a loading animation (#851, app/brand-mark.css) only the three parts
// move, the shapes stay as they are:
//   flow  – the two layers light up one after the other (loading: the
//           workspace's first load, signing in, the share target)
//   stack – the plan settles from above, then the layers appear (start-up)
// The system's "reduce motion" and "Animationen: Reduziert/Aus" show the
// still mark. The mark stays aria-hidden: the loading text around it is
// the accessible status.
export type BrandMarkAnimation = "flow" | "stack";

export function BrandMark({ size = 32, animation }: { size?: number; animation?: BrandMarkAnimation }) {
  const id = useId();
  return (
    <svg
      className={animation ? `brand-mark brand-mark-${animation}` : "brand-mark"}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop className="brand-mark-from" offset="0" stopColor="#1c1b44" />
          <stop className="brand-mark-to" offset="1" stopColor="#1c1b44" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="12.8" fill={`url(#${id})`} />
      <g transform="translate(-85.594 15.082) scale(0.34048)">
        <path className="brand-mark-ink brand-mark-plan" fill="#fff" fillRule="evenodd" d="M321.936 7.536L270.366 96.145A1.5 1.5 0 0 0 271.662 98.4L282.443 98.4A7.5 7.5 0 0 0 288.925 94.673L331.826 20.96A1.6 1.6 0 0 1 334.62 21.01L336.27 24.094L345.311 8.559L344.984 7.949A13.2 13.2 0 0 0 321.936 7.536Z M380.517 98.4L390.872 98.4A1.5 1.5 0 0 0 392.194 96.192L358.78 33.736L349.739 49.271L373.904 94.438A7.5 7.5 0 0 0 380.517 98.4Z" />
        <path className="brand-mark-l1" fill="#21BEA8" fillRule="evenodd" d="M298.556 96.145L350.126 7.536A13.2 13.2 0 0 1 373.174 7.949L420.384 96.192A1.5 1.5 0 0 1 419.062 98.4L408.707 98.4A7.5 7.5 0 0 1 402.094 94.438L362.81 21.01A1.6 1.6 0 0 0 360.016 20.96L317.115 94.673A7.5 7.5 0 0 1 310.633 98.4L299.852 98.4A1.5 1.5 0 0 1 298.556 96.145Z" />
      </g>
    </svg>
  );
}
