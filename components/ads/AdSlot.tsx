'use client';

import { useEffect, useRef } from 'react';

const ADSENSE_SCRIPT_ID = 'remi-adsense-script';
const ADSENSE_SCRIPT_SRC = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export interface AdSlotProps {
  slot: string;
}

/**
 * Reserved-height AdSense slot. Renders nothing unless both the client and the
 * slot ID are configured via NEXT_PUBLIC_ADSENSE_CLIENT and the slot prop (or
 * NEXT_PUBLIC_ADSENSE_SLOT fallback). Keeps layout stable while ads load and
 * injects the AdSense loader only when an ad will actually render.
 */
export function AdSlot({ slot }: AdSlotProps) {
  const client = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? '').trim();
  const resolvedSlot =
    (slot ?? '').trim() || (process.env.NEXT_PUBLIC_ADSENSE_SLOT ?? '').trim();
  const enabled = client.length > 0 && resolvedSlot.length > 0;
  const insRef = useRef<HTMLModElement>(null);

  useEffect(() => {
    if (!enabled) return;

    if (!document.getElementById(ADSENSE_SCRIPT_ID)) {
      const script = document.createElement('script');
      script.id = ADSENSE_SCRIPT_ID;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.remiAdsense = 'true';
      script.src = `${ADSENSE_SCRIPT_SRC}?client=${encodeURIComponent(client)}`;
      document.head.appendChild(script);
    }

    const ins = insRef.current;
    if (!ins || ins.dataset.pushed === 'true') return;

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      ins.dataset.pushed = 'true';
    } catch {
      // AdSense push failures must never break the page.
    }
  }, [client, enabled, resolvedSlot]);

  if (!enabled) {
    return null;
  }

  return (
    <aside aria-label="Iklan" className="w-full">
      <p className="mb-1 text-center font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">
        Iklan
      </p>
      <ins
        ref={insRef}
        className="adsbygoogle block min-h-[100px] w-full overflow-hidden rounded-2xl border-2 border-ink/20 bg-white/50"
        style={{ display: 'block', minHeight: '100px' }}
        data-ad-client={client}
        data-ad-slot={resolvedSlot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
