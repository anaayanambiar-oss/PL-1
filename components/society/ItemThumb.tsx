// components/society/ItemThumb.tsx
// A Society item's picture: its rendered 3D model (see lib/society-3d), or
// the emoji while the model renders / if the browser has no WebGL.
"use client";

import { useEffect, useState } from "react";
import type { SocietyItem } from "@/lib/society-config";

interface Props {
  item:       SocietyItem;
  size:       number;
  muted?:     boolean; // greyed-out "locked" look
  className?: string;
}

export default function ItemThumb({ item, size, muted = false, className = "" }: Props) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    import("@/lib/society-3d/thumbnails")
      .then((m) => m.getItemThumbnail(item.id))
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => {});
    return () => { alive = false; };
  }, [item.id]);

  const mutedCls = muted ? "grayscale opacity-55" : "";

  if (!src) {
    return (
      <span
        role="img"
        aria-label={item.name}
        className={`inline-flex items-center justify-center leading-none select-none ${mutedCls} ${className}`}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.6) }}
      >
        {item.icon}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={item.name}
      width={size}
      height={size}
      draggable={false}
      className={`object-contain animate-fade-up ${mutedCls} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
