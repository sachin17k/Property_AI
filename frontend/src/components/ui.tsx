"use client";

import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    const variants: Record<string, string> = {
      primary:
        "bg-gradient-to-b from-[#c4f24b] to-[#a8dc28] text-[#14231A] border border-[#95c81c] font-semibold shadow-[inset_0_2px_1px_rgba(255,255,255,0.75),inset_0_-2px_4px_rgba(20,35,26,0.08),0_4px_14px_rgba(181,232,56,0.45)] hover:from-[#ccf659] hover:to-[#b0e430] hover:-translate-y-0.5 hover:shadow-[inset_0_2px_1px_rgba(255,255,255,0.85),0_10px_26px_-2px_rgba(181,232,56,0.75),0_0_18px_rgba(181,232,56,0.5)] active:translate-y-0 active:scale-[0.98]",
      secondary:
        "bg-gradient-to-b from-[#1d3326] to-[#14231A] text-white border border-[#264232] font-medium shadow-[inset_0_1px_1px_rgba(255,255,255,0.22),0_4px_14px_rgba(20,35,26,0.24)] hover:from-[#243f2f] hover:to-[#182b20] hover:-translate-y-0.5 hover:shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_10px_24px_-2px_rgba(20,35,26,0.38),0_0_16px_rgba(74,124,89,0.35)] active:translate-y-0 active:scale-[0.98]",
      outline:
        "border border-[#D5D9CE] bg-gradient-to-b from-white to-[#F6F7F3] text-[#14231A] font-medium shadow-[inset_0_1px_1px_rgba(255,255,255,0.95),0_2px_8px_rgba(20,35,26,0.06)] hover:from-white hover:to-[#EEF0E8] hover:border-[#4A7C59]/50 hover:-translate-y-0.5 hover:shadow-[inset_0_1px_1px_rgba(255,255,255,1),0_8px_20px_-4px_rgba(74,124,89,0.22),0_0_12px_rgba(181,232,56,0.2)] active:translate-y-0 active:scale-[0.98]",
      ghost:
        "text-[#5C6B61] hover:bg-[#F1F2EC] hover:text-[#14231A] hover:shadow-[0_2px_10px_rgba(20,35,26,0.05)] active:scale-[0.98]",
      danger:
        "bg-gradient-to-b from-red-500 to-red-600 text-white border border-red-700 font-medium shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_4px_14px_rgba(220,38,38,0.28)] hover:-translate-y-0.5 hover:shadow-[inset_0_1px_1px_rgba(255,255,255,0.4),0_8px_22px_rgba(220,38,38,0.42)] active:translate-y-0 active:scale-[0.98]",
    };
    const sizes: Record<string, string> = {
      sm: "min-h-10 px-4 py-2 text-xs rounded-full tracking-tight",
      md: "min-h-11 px-6 py-2.5 text-sm rounded-full tracking-tight",
      lg: "min-h-12 px-7 py-3 text-base rounded-full tracking-tight",
    };
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "btn-ripple inline-flex items-center justify-center gap-2 transition-all duration-200 ease-out cursor-pointer select-none hover:scale-[1.03] active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7C59] focus-visible:ring-offset-2",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export function LivePill({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c8decb] bg-[#eef5ef] px-3 py-1 text-xs font-semibold text-[#14231A] shadow-[0_2px_10px_rgba(74,124,89,0.14)]">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#4A7C59] opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-[#4A7C59]" />
      </span>
      {label}
    </span>
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-3xl border border-[#dfe4d7] bg-gradient-to-b from-white to-[#fafbf7] shadow-[inset_0_1px_1px_rgba(255,255,255,0.95),0_4px_18px_-4px_rgba(20,35,26,0.06),0_0_0_1px_rgba(255,255,255,0.6)] transition-shadow duration-200 hover:shadow-[inset_0_1px_1px_rgba(255,255,255,1),0_10px_28px_-6px_rgba(74,124,89,0.14),0_0_16px_rgba(181,232,56,0.12)]",
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  className,
  tone = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "cobalt" | "success" | "warning" | "danger" | "demo";
}) {
  const tones: Record<string, string> = {
    neutral: "bg-[#F1F2EC] text-[#14231A] border-[#E2E5DC]",
    cobalt: "bg-[#eef5ef] text-[#2f5a3d] border-[#c8decb]",
    success: "bg-emerald-50 text-emerald-800 border-emerald-200",
    warning: "bg-amber-50 text-amber-800 border-amber-200",
    danger: "bg-red-50 text-red-700 border-red-200",
    demo: "bg-[#B5E838]/30 text-[#14231A] border-[#9fd024]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full min-h-10 rounded-xl border border-[#E2E5DC] bg-white px-3.5 py-2 text-sm text-[#14231A] placeholder:text-[#5C6B61] transition-shadow focus:outline-none focus:ring-2 focus:ring-[#4A7C59]/60 focus:border-[#4A7C59]",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-xl border border-[#E2E5DC] bg-white px-3.5 py-2 text-sm text-[#14231A] placeholder:text-[#5C6B61] transition-shadow focus:outline-none focus:ring-2 focus:ring-[#4A7C59]/60 focus:border-[#4A7C59]",
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "w-full min-h-10 rounded-xl border border-[#E2E5DC] bg-white px-3.5 py-2 text-sm text-[#14231A] transition-shadow focus:outline-none focus:ring-2 focus:ring-[#4A7C59]/60 focus:border-[#4A7C59]",
        className
      )}
      {...props}
    />
  );
}
