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
      className={`fixed inset-0 pointer-events-none -z-10 overflow-hidden ${
        isApp ? "opacity-20 blur-xl scale-105" : "opacity-100"
      } ${className}`}
      aria-hidden="true"
    >
      {prefersReducedMotion ? (
        // Accessibility Fallback for prefers-reduced-motion
        <img
          src="/media/bg-poster.webp"
          alt=""
          className="w-full h-full object-cover object-center"
        />
      ) : (
        <video
          autoPlay
          loop
          muted
          playsInline
          poster="/media/bg-poster.webp"
          className="w-full h-full object-cover object-center"
        >
          <source src="/media/bg-1080p.webm" type="video/webm" media="(min-width: 1024px)" />
          <source src="/media/bg-1080p.mp4" type="video/mp4" media="(min-width: 1024px)" />
          <source src="/media/bg-720p.webm" type="video/webm" />
          <source src="/media/bg-720p.mp4" type="video/mp4" />
        </video>
      )}

      {/* Dark Vignette / Contrast Overlays for AA Accessibility */}
      <div
        className={`absolute inset-0 ${
          isApp
            ? "bg-zinc-950/80"
            : "bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-zinc-950/85"
        }`}
      />
    </div>
  );
}
