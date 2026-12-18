"use client";

import React from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { BotanicalPattern } from "./botanical-pattern";

interface AppShellProps {
  children: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  actions?: React.ReactNode;
}

export function AppShell({ children, breadcrumbs = [], actions }: AppShellProps) {
  return (
    <div className="relative flex min-h-screen flex-col text-[#14231A]">
      <header className="sticky top-0 z-30 border-b border-[#cdd6c8]/80 bg-[#eff2ec]/80 backdrop-blur-md">
        <div className="mx-auto flex h-24 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-4 font-heading font-semibold tracking-tight text-[#14231A] shrink-0"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-b from-[#c4f24b] to-[#a8dc28] text-[#14231A] shadow-[0_3px_14px_rgba(181,232,56,0.5)]">
                <Building2 className="h-7 w-7" aria-hidden="true" />
              </span>
              <span className="font-heading text-2xl sm:text-3xl tracking-[-0.025em] font-extrabold">PROPERTY AI</span>
            </Link>

            {breadcrumbs.length > 1 && (
              <nav
                aria-label="Breadcrumb"
                className="hidden md:flex items-center gap-2 text-base min-w-0 overflow-hidden pl-5 border-l border-[#bccab5]"
              >
                {breadcrumbs.map((bc, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span className="text-[#9eb0a3]">/</span>}
                    {bc.href ? (
                      <Link href={bc.href} className="truncate font-medium text-[#5C6B61] hover:text-[#14231A]">
                        {bc.label}
                      </Link>
                    ) : (
                      <span className="truncate font-semibold text-[#14231A]">{bc.label}</span>
                    )}
                  </React.Fragment>
                ))}
              </nav>
            )}
          </div>

          {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
        </div>
      </header>

      <main className="relative flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <BotanicalPattern tone="light" />
        </div>
        <div className="relative z-10 animate-page-in">{children}</div>
      </main>
    </div>
  );
}
