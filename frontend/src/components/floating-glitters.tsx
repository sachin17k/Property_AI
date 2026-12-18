"use client";

import React from "react";

const GLITTERS = [
  { left: "10%", top: "22%", size: 3, duration: "8.5s", delay: "0s" },
  { left: "26%", top: "64%", size: 3.5, duration: "9.8s", delay: "1.4s" },
  { left: "48%", top: "28%", size: 2.5, duration: "8.0s", delay: "2.6s" },
  { left: "66%", top: "70%", size: 3, duration: "9.2s", delay: "0.9s" },
  { left: "82%", top: "30%", size: 3.5, duration: "8.8s", delay: "1.9s" },
  { left: "90%", top: "68%", size: 2.5, duration: "9.5s", delay: "3.1s" },
];

/**
 * Minimal soft floating light glitters scoped to dark green (#14231A) sections.
 */
export function FloatingGlitters() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none">
      {GLITTERS.map((g, idx) => (
        <span
          key={idx}
          className="animate-glitter absolute rounded-full bg-[#B5E838]/85"
          style={
            {
              left: g.left,
              top: g.top,
              width: `${g.size}px`,
              height: `${g.size}px`,
              boxShadow: "0 0 8px 2px rgba(181, 232, 56, 0.4)",
              "--glitter-duration": g.duration,
              "--glitter-delay": g.delay,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
