// components/society/TownView.tsx
// The town as a 3D diorama: every purchase appears on its own plot (see
// lib/society-3d/town.ts). Falls back to the tile grid without WebGL.
"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { getItem } from "@/lib/society-config";
import ItemThumb from "./ItemThumb";

const Town3D = dynamic(() => import("./Town3D"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <span className="text-sm font-semibold text-mid animate-pulse">Loading your town…</span>
    </div>
  ),
});

interface Props {
  ownedItems: string[]; // item ids, one per purchase, oldest first
}

export default function TownView({ ownedItems }: Props) {
  const [no3d, setNo3d] = useState(false);
  const onUnsupported = useCallback(() => setNo3d(true), []);
  const items = ownedItems.map(getItem).filter((i) => i !== undefined);

  return (
    <div className="rounded-3xl border border-black/[0.07] shadow-card-lg overflow-hidden bg-white">

      <div className="relative bg-gradient-to-r from-brand-blue to-indigo-700 px-6 py-4 flex
                      items-center justify-between">
        <div>
          <p className="text-white/70 text-xs font-bold uppercase tracking-wider mb-0.5">
            Your Town
          </p>
          <p className="text-white font-display font-bold text-lg leading-tight">
            {items.length === 0
              ? "Nothing built yet"
              : `${items.length} ${items.length === 1 ? "thing" : "things"} built`}
          </p>
        </div>
        {!no3d && (
          <span className="text-[11px] font-semibold text-white/80 bg-white/15 rounded-full px-2.5 py-1">
            Drag to look around
          </span>
        )}
      </div>

      {no3d ? (
        <div className="p-6 bg-gradient-to-b from-sky-50 to-green-50/60 min-h-[180px]">
          {items.length === 0 ? (
            <p className="text-sm text-mid text-center py-8">
              Your town is an empty field. Pick something from the catalog to build your first piece!
            </p>
          ) : (
            <ul className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-3">
              {items.map((item, i) => (
                <li key={`${item.id}-${i}`}
                    className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-white/80
                               border border-black/[0.05] shadow-sm">
                  <ItemThumb item={item} size={56} />
                  <span className="text-[11px] font-semibold text-ink text-center leading-tight">{item.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          {/* Sky backdrop behind a transparent canvas */}
          <div className="relative h-[380px] sm:h-[440px] bg-[radial-gradient(ellipse_at_50%_20%,#f0f9ff_0%,#bfe3ff_55%,#93c5fd_100%)]">
            <Town3D ownedItems={ownedItems} onUnsupported={onUnsupported} />
            {items.length === 0 && (
              <p className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 w-[85%] text-center
                            text-xs font-semibold text-ink-soft bg-white/80 backdrop-blur rounded-full px-3 py-1.5 shadow-sm">
                An empty island! Build something from the catalog to start your town.
              </p>
            )}
          </div>
          {items.length > 0 && (
            <ul className="flex gap-2 overflow-x-auto px-4 py-3 border-t border-black/[0.06] bg-slate-50/70"
                aria-label="Built so far">
              {items.map((item, i) => (
                <li key={`${item.id}-${i}`}
                    className="flex flex-shrink-0 items-center gap-1.5 rounded-full bg-white pl-1 pr-3 py-1
                               ring-1 ring-black/[0.06] shadow-sm">
                  <ItemThumb item={item} size={28} />
                  <span className="text-[11px] font-semibold text-ink whitespace-nowrap">{item.name}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
