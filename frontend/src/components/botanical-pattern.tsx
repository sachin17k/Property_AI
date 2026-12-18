"use client";

import React from "react";

/**
 * Subtle, non-intrusive botanical branch & bird silhouette watermark.
 * Uses inverted colors depending on the surface:
 * - tone="dark": light alabaster/lime strokes on deep forest (#14231A)
 * - tone="light": deep forest/sage strokes on warm alabaster (#F8F8F5)
 */
export function BotanicalPattern({ tone = "light" }: { tone?: "light" | "dark" }) {
  const strokeMain = tone === "dark" ? "#B5E838" : "#4A7C59";
  const strokeSoft = tone === "dark" ? "#F8F8F5" : "#14231A";
  const opacity = tone === "dark" ? "opacity-[0.10]" : "opacity-[0.07]";

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 600 600"
      fill="none"
      className={`pointer-events-none select-none absolute inset-0 h-full w-full object-cover animate-botanical-float ${opacity}`}
      preserveAspectRatio="xMidYMid slice"
    >
      {/* Graceful arched botanical branch */}
      <path
        d="M40 560 C 130 430, 220 340, 390 210 C 460 155, 520 110, 575 45"
        stroke={strokeSoft}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Leaves along the branch */}
      <path
        d="M160 430 C 140 380, 170 330, 215 340 C 205 385, 185 415, 160 430 Z"
        stroke={strokeMain}
        strokeWidth="1.4"
      />
      <path
        d="M225 365 C 255 320, 305 325, 315 365 C 275 375, 245 375, 225 365 Z"
        stroke={strokeSoft}
        strokeWidth="1.4"
      />
      <path
        d="M295 290 C 275 240, 305 195, 348 208 C 338 250, 318 275, 295 290 Z"
        stroke={strokeMain}
        strokeWidth="1.4"
      />
      <path
        d="M365 230 C 400 185, 450 190, 458 232 C 420 242, 388 240, 365 230 Z"
        stroke={strokeSoft}
        strokeWidth="1.4"
      />
      <path
        d="M445 162 C 430 120, 458 82, 495 96 C 485 130, 468 150, 445 162 Z"
        stroke={strokeMain}
        strokeWidth="1.4"
      />

      {/* Minimalist floral blossom */}
      <g transform="translate(470, 390)">
        <circle cx="0" cy="0" r="5" stroke={strokeMain} strokeWidth="1.4" />
        <ellipse cx="0" cy="-20" rx="8" ry="14" stroke={strokeSoft} strokeWidth="1.3" />
        <ellipse cx="19" cy="-6" rx="8" ry="14" transform="rotate(72 19 -6)" stroke={strokeSoft} strokeWidth="1.3" />
        <ellipse cx="12" cy="16" rx="8" ry="14" transform="rotate(144 12 16)" stroke={strokeSoft} strokeWidth="1.3" />
        <ellipse cx="-12" cy="16" rx="8" ry="14" transform="rotate(-144 -12 16)" stroke={strokeSoft} strokeWidth="1.3" />
        <ellipse cx="-19" cy="-6" rx="8" ry="14" transform="rotate(-72 -19 -6)" stroke={strokeSoft} strokeWidth="1.3" />
      </g>

      {/* Minimalist soaring bird silhouette */}
      <path
        d="M140 160 C 165 138, 195 142, 212 164 C 228 142, 258 138, 282 160 C 254 152, 228 162, 212 182 C 196 162, 170 152, 140 160 Z"
        stroke={strokeMain}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
