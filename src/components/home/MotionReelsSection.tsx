"use client";

import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Film,
  MessageCircle,
  ShoppingBag,
  Heart,
  ArrowUpRight,
  CheckCircle2,
  RotateCw,
} from "lucide-react";
import { catalogItems, CatalogItem } from "@/data/catalog";
import { eventItems } from "@/data/events";
import { useWishlist } from "@/context/WishlistContext";
import { useReserve } from "@/context/ReserveContext";
import { catalogItemToProduct } from "@/utils/catalogAdapter";
import { copyImageToClipboard } from "@/utils/whatsappImage";
import { siteConfig } from "@/config/site";

interface MotionReelsSectionProps {
  onQuickView?: (item: CatalogItem) => void;
}

function normalizeIndex(step: number, count: number): number {
  if (count <= 0) return 0;
  return ((step % count) + count) % count;
}

function applyCircularLayout(
  cardEls: (HTMLDivElement | null)[],
  phase: number,
  count: number,
  stageWidth: number
) {
  if (count === 0) return;
  const isMobile = stageWidth < 640;
  const radiusX =
    count === 1
      ? 0
      : isMobile
      ? Math.max(118, stageWidth * 0.33)
      : Math.min(315, stageWidth * 0.29);
  const arcLift = count === 1 ? 0 : isMobile ? 28 : 42;

  for (let idx = 0; idx < count; idx++) {
    const el = cardEls[idx];
    if (!el) continue;

    const theta = count === 1 ? 0 : ((idx - phase) * (2 * Math.PI)) / count;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const depth = (cosT + 1) / 2; // 1 = front center, 0.5 = left/right flank, 0 = back

    const x = sinT * radiusX;
    const y = -arcLift * (1 - depth);
    const scale = 0.62 + 0.38 * Math.pow(depth, 0.85);
    const rotateY = -sinT * (isMobile ? 14 : 18);
    const opacity = 0.34 + 0.66 * Math.pow(depth, 0.9);
    const zIndex = Math.round(depth * 100);

    el.style.transform = `translate3d(calc(-50% + ${x.toFixed(2)}px), calc(-50% + ${y.toFixed(
      2
    )}px), 0) perspective(1200px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    el.style.opacity = opacity.toFixed(3);
    el.style.zIndex = String(zIndex);
  }
}

export const MotionReelsSection: React.FC<MotionReelsSectionProps> = ({ onQuickView }) => {
  const { isInWishlist, toggleWishlist } = useWishlist();
  const { items: reserveItems, addToReserve } = useReserve();

  const reels: CatalogItem[] = useMemo(() => {
    const outfitVideos = catalogItems.filter((item) => item.mediaType === "video");
    const videoEvent = eventItems.find((e) => e.mediaType === "video");
    if (videoEvent) {
      const tourReel: CatalogItem = {
        id: videoEvent.id,
        slug: videoEvent.slug,
        name: videoEvent.title,
        category: "Outfits",
        categorySlug: "outfits",
        mediaType: "video",
        mediaUrl: videoEvent.mediaUrl,
        description: videoEvent.description,
        badge: videoEvent.badge || "Store Tour",
        fit: "Showroom Tour",
        fabric: "Curated Menswear",
        code: "ABC-TOUR-01",
        inStock: true,
        tags: videoEvent.highlights,
      };
      return [...outfitVideos, tourReel];
    }
    return outfitVideos;
  }, []);

  const count = reels.length;
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [mutedIndex, setMutedIndex] = useState<number | null>(null);
  const [autoOrbit, setAutoOrbit] = useState<boolean>(true);
  const [isDraggingUi, setIsDraggingUi] = useState<boolean>(false);
  const [justReserved, setJustReserved] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);

  // Animation state stored in refs for zero-rerender 60fps circular motion
  const phaseRef = useRef<number>(0);
  const targetStepRef = useRef<number | null>(null);
  const stageWidthRef = useRef<number>(1000);
  const isHoveredRef = useRef<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const justDraggedRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragStartPhaseRef = useRef<number>(0);
  const lastPointerXRef = useRef<number>(0);
  const lastPointerTimeRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);
  const dragMovedRef = useRef<boolean>(false);
  const activeIndexRef = useRef<number>(0);
  const playingIndexRef = useRef<number | null>(null);
  const autoOrbitRef = useRef<boolean>(true);
  const prefersReducedMotionRef = useRef<boolean>(false);

  useEffect(() => {
    playingIndexRef.current = playingIndex;
  }, [playingIndex]);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  const activeReel = reels[activeIndex] || reels[0];
  const isFavorited = activeReel ? isInWishlist(activeReel.id) : false;
  const isReserved = activeReel ? reserveItems.some((r) => r.product.id === activeReel.id) : false;

  // Measure stage and apply initial layout before paint
  useLayoutEffect(() => {
    const updateWidth = () => {
      if (stageRef.current) {
        stageWidthRef.current = stageRef.current.clientWidth || 1000;
        applyCircularLayout(cardRefs.current, phaseRef.current, count, stageWidthRef.current);
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [count]);

  // Respect prefers-reduced-motion without synchronous setState in effect
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    prefersReducedMotionRef.current = mediaQuery.matches;
    const onChange = (e: MediaQueryListEvent) => {
      prefersReducedMotionRef.current = e.matches;
    };
    mediaQuery.addEventListener("change", onChange);
    return () => mediaQuery.removeEventListener("change", onChange);
  }, []);

  // Main 60fps circular animation loop
  useEffect(() => {
    if (count === 0) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!isDraggingRef.current) {
        const target = targetStepRef.current;
        if (target !== null) {
          const diff = target - phaseRef.current;
          if (Math.abs(diff) < 0.001) {
            phaseRef.current = target;
            targetStepRef.current = null;
          } else {
            const factor = 1 - Math.exp(-9.5 * dt);
            phaseRef.current += diff * factor;
          }
        } else if (
          autoOrbitRef.current &&
          !prefersReducedMotionRef.current &&
          !isHoveredRef.current &&
          playingIndexRef.current === null
        ) {
          // Gentle continuous circular orbit (~4.2s per reel)
          phaseRef.current += dt * 0.24;
        }
      }

      applyCircularLayout(cardRefs.current, phaseRef.current, count, stageWidthRef.current);

      const nearestIdx = normalizeIndex(Math.round(phaseRef.current), count);
      if (nearestIdx !== activeIndexRef.current) {
        activeIndexRef.current = nearestIdx;
        setActiveIndex(nearestIdx);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [count]);

  const rotateToIndex = useCallback(
    (idx: number, autoPlay: boolean) => {
      if (count === 0) return;
      const base = Math.round(targetStepRef.current ?? phaseRef.current);
      const baseIdx = normalizeIndex(base, count);
      let delta = idx - baseIdx;
      if (delta > count / 2) delta -= count;
      if (delta < -count / 2) delta += count;

      targetStepRef.current = base + delta;

      if (playingIndexRef.current !== null && playingIndexRef.current !== idx) {
        videoRefs.current[playingIndexRef.current]?.pause();
      }

      if (autoPlay) {
        setPlayingIndex(idx);
        const vid = videoRefs.current[idx];
        if (vid) {
          vid.currentTime = 0;
          vid.play().catch(() => {});
        }
      } else if (playingIndexRef.current !== idx) {
        setPlayingIndex(null);
      }
    },
    [count]
  );

  const stepCircular = useCallback(
    (direction: 1 | -1) => {
      if (count === 0) return;
      const base = Math.round(targetStepRef.current ?? phaseRef.current);
      const nextStep = base + direction;
      const nextIdx = normalizeIndex(nextStep, count);
      targetStepRef.current = nextStep;

      const wasPlaying = playingIndexRef.current !== null;
      if (playingIndexRef.current !== null && playingIndexRef.current !== nextIdx) {
        videoRefs.current[playingIndexRef.current]?.pause();
      }

      if (wasPlaying) {
        setPlayingIndex(nextIdx);
        const vid = videoRefs.current[nextIdx];
        if (vid) {
          vid.currentTime = 0;
          vid.play().catch(() => {});
        }
      }
    },
    [count]
  );

  const togglePlay = (idx: number) => {
    const vid = videoRefs.current[idx];
    if (!vid) return;
    if (playingIndex === idx) {
      vid.pause();
      setPlayingIndex(null);
    } else {
      videoRefs.current.forEach((v, i) => {
        if (i !== idx) v?.pause();
      });
      // Snap cleanly to front if slightly mid-orbit
      const base = Math.round(phaseRef.current);
      const baseIdx = normalizeIndex(base, count);
      if (baseIdx === idx) {
        targetStepRef.current = base;
      }
      vid.play().catch(() => {});
      setPlayingIndex(idx);
    }
  };

  const handleCardClick = (idx: number) => {
    if (justDraggedRef.current) return;
    const frontIdx = normalizeIndex(Math.round(phaseRef.current), count);
    if (idx === frontIdx) {
      togglePlay(idx);
    } else {
      rotateToIndex(idx, true);
    }
  };

  const toggleMute = (idx: number) => {
    const vid = videoRefs.current[idx];
    if (!vid) return;
    const currentlyMuted = mutedIndex !== idx;
    videoRefs.current.forEach((v, i) => {
      if (v) v.muted = i !== idx ? true : !currentlyMuted;
    });
    setMutedIndex(currentlyMuted ? idx : null);
  };

  const handleVideoEnded = () => {
    setPlayingIndex(null);
    const base = Math.round(targetStepRef.current ?? phaseRef.current);
    const nextStep = base + 1;
    const nextIdx = normalizeIndex(nextStep, count);
    targetStepRef.current = nextStep;
    setTimeout(() => {
      setPlayingIndex(nextIdx);
      const vid = videoRefs.current[nextIdx];
      if (vid) {
        vid.currentTime = 0;
        vid.play().catch(() => {});
      }
    }, 320);
  };

  // Pointer drag / swipe to spin the circular carousel
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    isDraggingRef.current = true;
    dragMovedRef.current = false;
    setIsDraggingUi(true);
    targetStepRef.current = null;
    dragStartXRef.current = e.clientX;
    dragStartPhaseRef.current = phaseRef.current;
    lastPointerXRef.current = e.clientX;
    lastPointerTimeRef.current = performance.now();
    velocityRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 6) {
      dragMovedRef.current = true;
    }
    const sensitivity = stageWidthRef.current < 640 ? 165 : 240;
    phaseRef.current = dragStartPhaseRef.current - dx / sensitivity;

    const now = performance.now();
    const dt = (now - lastPointerTimeRef.current) / 1000;
    if (dt > 0.004) {
      const vx = (e.clientX - lastPointerXRef.current) / dt;
      velocityRef.current = -vx / sensitivity;
      lastPointerXRef.current = e.clientX;
      lastPointerTimeRef.current = now;
    }
  };

  const finishDrag = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    setIsDraggingUi(false);

    if (dragMovedRef.current) {
      justDraggedRef.current = true;
      setTimeout(() => {
        justDraggedRef.current = false;
      }, 60);

      const projected = phaseRef.current + Math.max(-0.6, Math.min(0.6, velocityRef.current * 0.14));
      targetStepRef.current = Math.round(projected);
    }
  };

  const handleAddToReserve = () => {
    if (!activeReel) return;
    addToReserve(catalogItemToProduct(activeReel), activeReel.fit || "Standard", "Default", 1);
    setJustReserved(true);
    setTimeout(() => setJustReserved(false), 3000);
  };

  const handleWhatsApp = async () => {
    if (!activeReel) return;
    const text =
      `Hello AB Collections Kavoor!\n\n` +
      `I am inquiring about this motion showcase outfit:\n` +
      `• Item: "${activeReel.name}"\n` +
      `• Code: ${activeReel.code}\n` +
      `• Category: ${activeReel.category}\n` +
      (activeReel.fit ? `• Fit: ${activeReel.fit}\n` : "") +
      (activeReel.fabric ? `• Fabric: ${activeReel.fabric}\n` : "") +
      `\nCould you please share available sizes and in-store trial details at your Kavoor showroom?`;
    try {
      await copyImageToClipboard(activeReel.mediaUrl);
    } catch {
      /* non-blocking */
    }
    window.open(
      `https://wa.me/${siteConfig.contact.whatsappNumber}?text=${encodeURIComponent(text)}`,
      "_blank"
    );
  };

  if (!reels || reels.length === 0) return null;

  return (
    <section
      className="py-12 sm:py-16 w-full overflow-hidden"
      onMouseLeave={() => {
        isHoveredRef.current = false;
        finishDrag();
      }}
    >
      {/* Header */}
      <div className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-neutral-100 text-neutral-800 text-xs font-mono font-semibold uppercase tracking-wider mb-3 border border-neutral-200">
            <Film className="w-3.5 h-3.5 text-neutral-600" />
            <span>Showroom Reels • {reels.length} Motion Edits</span>
          </div>
          <h2 className="editorial-headline text-3xl sm:text-4xl lg:text-5xl font-black uppercase tracking-tight text-neutral-950">
            Wardrobe In Motion
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 mt-2 max-w-lg leading-relaxed">
            Reels orbit continuously in a 360° loop. Tap any reel to play, drag to spin, or use arrows to rotate.
          </p>
        </div>

        {/* Circular Orbit Controls + Arrow Nav */}
        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            suppressHydrationWarning
            onClick={() => setAutoOrbit((prev) => !prev)}
            aria-label={autoOrbit ? "Pause circular orbit" : "Resume circular orbit"}
            className={`px-3 py-1.5 rounded-full text-xs font-mono font-medium flex items-center gap-2 transition-all cursor-pointer border ${
              autoOrbit
                ? "bg-neutral-950 text-white border-neutral-950"
                : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
            }`}
            title={autoOrbit ? "Pause auto-orbit" : "Resume auto-orbit"}
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${autoOrbit && playingIndex === null ? "animate-spin" : ""}`}
              style={{ animationDuration: "5s" }}
            />
            <span>{autoOrbit ? "Orbit: ON" : "Orbit: PAUSED"}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              suppressHydrationWarning
              onClick={() => stepCircular(-1)}
              aria-label="Rotate to previous reel"
              className="w-9 h-9 rounded-full border border-neutral-200 bg-white hover:bg-neutral-950 hover:text-white hover:border-neutral-950 flex items-center justify-center transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono font-semibold text-neutral-500 w-14 text-center">
              {String(activeIndex + 1).padStart(2, "0")} / {String(reels.length).padStart(2, "0")}
            </span>
            <button
              suppressHydrationWarning
              onClick={() => stepCircular(1)}
              aria-label="Rotate to next reel"
              className="w-9 h-9 rounded-full border border-neutral-200 bg-white hover:bg-neutral-950 hover:text-white hover:border-neutral-950 flex items-center justify-center transition-all cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 3D Circular Orbit Reel Stage */}
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Subtle circular floor arc indicator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 bottom-5 -translate-x-1/2 w-[82%] max-w-[780px] h-14 rounded-[100%] border border-neutral-200/80 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.06)_0%,transparent_72%)]"
        />

        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              stepCircular(-1);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              stepCircular(1);
            }
          }}
          tabIndex={0}
          role="region"
          aria-label="Circular showroom reels carousel"
          className={`relative w-full h-[500px] sm:h-[580px] select-none touch-pan-y outline-none ${
            isDraggingUi ? "cursor-grabbing" : "cursor-grab"
          }`}
        >
          {reels.map((reel, idx) => {
            const isActive = idx === activeIndex;
            const isPlaying = playingIndex === idx;
            const isMuted = mutedIndex !== idx;

            return (
              <div
                key={reel.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                onMouseEnter={() => {
                  isHoveredRef.current = true;
                }}
                onMouseLeave={() => {
                  isHoveredRef.current = false;
                }}
                onClick={() => handleCardClick(idx)}
                className={`absolute left-1/2 top-[52%] w-[265px] sm:w-[305px] h-[440px] sm:h-[510px] rounded-3xl overflow-hidden cursor-pointer bg-neutral-900 border shadow-2xl will-change-transform transition-colors duration-300 ${
                  isActive ? "border-neutral-600 ring-1 ring-black/10" : "border-neutral-800/90"
                }`}
              >
                <video
                  ref={(el) => {
                    videoRefs.current[idx] = el;
                  }}
                  src={reel.mediaUrl}
                  playsInline
                  muted={isMuted}
                  preload="metadata"
                  onEnded={handleVideoEnded}
                  className="w-full h-full object-cover pointer-events-none"
                />

                {/* Gradient overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent pointer-events-none" />

                {/* Top controls — active front card */}
                {isActive && (
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-20">
                    <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md text-[10px] font-mono text-white border border-white/15">
                      {reel.badge || "Motion Reel"}
                    </span>
                    <div className="flex gap-1.5 pointer-events-auto">
                      <button
                        suppressHydrationWarning
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMute(idx);
                        }}
                        aria-label={isMuted ? "Unmute reel audio" : "Mute reel audio"}
                        className="w-7 h-7 rounded-full bg-black/70 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black transition-all cursor-pointer"
                      >
                        {isMuted ? (
                          <VolumeX className="w-3 h-3 text-neutral-400" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        suppressHydrationWarning
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlay(idx);
                        }}
                        aria-label={isPlaying ? "Pause reel" : "Play reel"}
                        className="w-7 h-7 rounded-full bg-black/70 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black transition-all cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="w-3 h-3" />
                        ) : (
                          <Play className="w-3 h-3 fill-white" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Center play icon when paused */}
                {!isPlaying && (
                  <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
                    <div
                      className={`rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center transition-all ${
                        isActive ? "w-14 h-14" : "w-10 h-10"
                      }`}
                    >
                      <Play
                        className={`fill-white text-white ml-0.5 ${
                          isActive ? "w-6 h-6" : "w-4 h-4"
                        }`}
                      />
                    </div>
                  </div>
                )}

                {/* Bottom info */}
                <div className="absolute bottom-0 inset-x-0 p-4 z-20 pointer-events-none">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold block">
                    Reel {String(idx + 1).padStart(2, "0")}
                  </span>
                  <p className={`font-bold text-white line-clamp-1 mt-0.5 ${isActive ? "text-sm" : "text-xs"}`}>
                    {reel.name}
                  </p>
                  {isActive && (
                    <span className="text-[10px] font-mono text-neutral-400 mt-0.5 block">
                      {reel.code}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Orbital Selector Dots */}
        <div className="flex items-center justify-center gap-2 mt-2">
          {reels.map((reel, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={reel.id}
                suppressHydrationWarning
                onClick={() => rotateToIndex(idx, false)}
                aria-label={`Rotate to Reel ${idx + 1}: ${reel.name}`}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  isCurrent ? "w-8 bg-neutral-950" : "w-2 bg-neutral-300 hover:bg-neutral-500"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Active Reel Detail Panel */}
      <div
        className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto mt-8"
        onMouseEnter={() => {
          isHoveredRef.current = true;
        }}
        onMouseLeave={() => {
          isHoveredRef.current = false;
        }}
      >
        <div className="rounded-[24px] bg-[#0c0c0c] text-white border border-neutral-800 p-5 sm:p-8 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-start gap-6">
            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-3">
                <span className="px-3 py-1 rounded-full text-xs font-mono font-bold uppercase tracking-wider bg-white/10 text-neutral-200 border border-white/15">
                  {activeReel.category}
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-mono font-medium bg-neutral-800 text-neutral-200 border border-neutral-700">
                  {activeReel.badge || "In-Store Motion"}
                </span>
                <span className="text-xs font-mono text-neutral-500 ml-auto">{activeReel.code}</span>
              </div>

              <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-snug">
                {activeReel.name}
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-neutral-400 leading-relaxed">
                {activeReel.description}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 text-xs max-w-sm">
                <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-neutral-500 block text-[10px] uppercase font-mono tracking-wider font-semibold">
                    Fit
                  </span>
                  <span className="font-bold text-white mt-0.5 block">{activeReel.fit}</span>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-neutral-500 block text-[10px] uppercase font-mono tracking-wider font-semibold">
                    Fabric
                  </span>
                  <span className="font-bold text-white mt-0.5 block truncate">{activeReel.fabric}</span>
                </div>
              </div>

              {activeReel.tags && activeReel.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {activeReel.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 rounded-md text-[11px] font-mono bg-white/5 text-neutral-400 border border-white/5"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-3 sm:min-w-[220px]">
              {justReserved && (
                <div className="p-3 rounded-2xl bg-white text-neutral-950 text-xs font-semibold flex items-center justify-between gap-2 shadow-xl">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Added to Reserve!</span>
                  </div>
                  <Link href="/reserve" className="underline font-bold shrink-0">
                    View →
                  </Link>
                </div>
              )}

              <button
                suppressHydrationWarning
                onClick={handleWhatsApp}
                className="group flex items-center justify-between py-2.5 pl-5 pr-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-md transition-all hover:scale-[1.01] cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 fill-white text-emerald-600" />
                  <span>Inquire on WhatsApp</span>
                </div>
                <span className="w-8 h-8 rounded-full bg-emerald-950 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </span>
              </button>

              <div className="flex gap-2">
                <button
                  suppressHydrationWarning
                  onClick={handleAddToReserve}
                  className={`flex-1 px-4 py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer border ${
                    isReserved || justReserved
                      ? "bg-white text-neutral-950 border-white"
                      : "bg-white/10 hover:bg-white/20 text-white border-white/15"
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{justReserved ? "Reserved!" : isReserved ? "In Reserve" : "Hold for Trial"}</span>
                </button>

                <button
                  suppressHydrationWarning
                  onClick={() => toggleWishlist(catalogItemToProduct(activeReel))}
                  aria-label={isFavorited ? "Remove from Favorites" : "Save to Favorites"}
                  className={`p-2.5 rounded-full border transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                    isFavorited
                      ? "bg-white text-red-500 border-white"
                      : "bg-white/10 hover:bg-white/20 border-white/15 text-neutral-300"
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorited ? "fill-red-500 text-red-500" : ""}`} />
                </button>

                {onQuickView && (
                  <button
                    suppressHydrationWarning
                    onClick={() => onQuickView(activeReel)}
                    aria-label="Quick view reel item"
                    className="hidden sm:flex p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-neutral-300 transition-all cursor-pointer items-center justify-center shrink-0"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
