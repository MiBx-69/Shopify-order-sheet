import React from "react";

interface LogoProps {
  size?: number;
  showText?: boolean;
  subtitle?: string;
  className?: string;
}

export default function Logo({ size = 32, showText = false, subtitle = "Order Sheet", className = "" }: LogoProps) {
  return (
    <div className={`app-logo-wrap ${className}`} style={{ display: "inline-flex", alignItems: "center", gap: "10px", userSelect: "none" }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ flexShrink: 0, filter: "drop-shadow(0 2px 5px rgba(79, 70, 229, 0.28))" }}
      >
        <defs>
          <linearGradient id="logoBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="45%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>
          <linearGradient id="logoAccentGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
        </defs>

        {/* Squircle Base */}
        <rect x="6" y="6" width="108" height="108" rx="28" fill="url(#logoBgGrad)" />
        <rect x="7" y="7" width="106" height="106" rx="27" fill="none" stroke="#ffffff" strokeWidth="2" strokeOpacity="0.35" />

        {/* Glass Sheet Container */}
        <rect x="22" y="22" width="76" height="76" rx="12" fill="#0f172a" fillOpacity="0.32" />

        {/* Header Bar */}
        <rect x="28" y="29" width="64" height="12" rx="4" fill="#ffffff" fillOpacity="0.3" />
        <circle cx="35" cy="35" r="2.5" fill="#ffffff" />
        <rect x="42" y="33.5" width="22" height="3" rx="1.5" fill="#ffffff" />
        <rect x="70" y="33.5" width="16" height="3" rx="1.5" fill="#ffffff" fillOpacity="0.8" />

        {/* Order Row 1 */}
        <rect x="28" y="46" width="64" height="12" rx="4" fill="#ffffff" fillOpacity="0.16" />
        <rect x="33" y="50.5" width="12" height="3" rx="1.5" fill="#93c5fd" />
        <rect x="49" y="50.5" width="24" height="3" rx="1.5" fill="#ffffff" fillOpacity="0.95" />
        <circle cx="83" cy="52" r="3" fill="#10b981" />

        {/* Order Row 2 */}
        <rect x="28" y="63" width="64" height="12" rx="4" fill="#ffffff" fillOpacity="0.16" />
        <rect x="33" y="67.5" width="12" height="3" rx="1.5" fill="#93c5fd" />
        <rect x="49" y="67.5" width="18" height="3" rx="1.5" fill="#ffffff" fillOpacity="0.95" />
        <rect x="76" y="66" width="12" height="6" rx="3" fill="#a78bfa" />

        {/* Order Row 3 */}
        <rect x="28" y="80" width="64" height="12" rx="4" fill="#ffffff" fillOpacity="0.16" />
        <rect x="33" y="84.5" width="12" height="3" rx="1.5" fill="#93c5fd" />
        <rect x="49" y="84.5" width="22" height="3" rx="1.5" fill="#ffffff" fillOpacity="0.75" />
        <circle cx="83" cy="86" r="2.5" fill="#f59e0b" />

        {/* Verified Live Corner Indicator */}
        <circle cx="98" cy="22" r="10" fill="#10b981" stroke="#ffffff" strokeWidth="2.5" />
        <path d="M95 22l2 2 4.5-4.5" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      {showText && (
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
          <span style={{ fontSize: "16px", fontWeight: 700, letterSpacing: "-0.02em", color: "var(--ink)" }}>
            Universes Raw
          </span>
          {subtitle && (
            <span style={{ fontSize: "12px", fontWeight: 550, color: "var(--muted)", letterSpacing: "0.01em" }}>
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

