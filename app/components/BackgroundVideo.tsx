// Optimized Looping Video Background Component with Reduced-Motion Fallback
import { useEffect, useState } from "react";

interface BackgroundVideoProps {
  variant?: "landing" | "app";
  className?: string;
}

export function BackgroundVideo({ variant = "landing", className = "" }: BackgroundVideoProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);

    const handler = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };

    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  const isApp = variant === "app";

  return (
    <div
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#07070a] ${className}`}
      aria-hidden="true"
    >
      <div
        className={`w-full h-full transition-all duration-700 ${
          isApp ? "opacity-35 blur-2xl scale-105" : "opacity-65 scale-[1.01]"
        }`}
      >
        {prefersReducedMotion ? (
          <img
            src="/media/bg-poster.webp"
            alt=""
            loading="eager"
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <video
            autoPlay
            loop
            muted
            playsInline
            preload={isApp ? "metadata" : "auto"}
            poster="/media/bg-poster.webp"
            className="w-full h-full object-cover object-center"
          >
            <source src="/media/bg-1080p.webm" type="video/webm" media="(min-width: 1024px)" />
            <source src="/media/bg-1080p.mp4" type="video/mp4" media="(min-width: 1024px)" />
            <source src="/media/bg-720p.webm" type="video/webm" />
            <source src="/media/bg-720p.mp4" type="video/mp4" />
          </video>
        )}
      </div>

      {/* Subtle grid + dark contrast vignette for AA accessibility */}
      <div
        className={`absolute inset-0 ${
          isApp
            ? "bg-gradient-to-br from-zinc-950/85 via-zinc-950/75 to-zinc-950/90"
            : "bg-gradient-to-t from-zinc-950/95 via-zinc-950/55 to-zinc-950/80"
        }`}
      />
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
    </div>
  );
}
