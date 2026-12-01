// Optimized Looping Video Background Component with Reduced-Motion Fallback
import { useEffect, useState } from "react";

interface BackgroundVideoProps {
  variant?: "landing" | "app";
  className?: string;
}

export function BackgroundVideo({ className = "" }: BackgroundVideoProps) {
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

  return (
    <div
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#060609] ${className}`}
      aria-hidden="true"
    >
      <div className="w-full h-full opacity-75">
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
            autoFocus={false}
            preload="auto"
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

      {/* Balanced contrast vignette across all pages for crisp AA/AAA text readability */}
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/65 via-zinc-950/35 to-zinc-950/75" />
    </div>
  );
}
