"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";

/**
 * The saved item a tool page is showing, from its link (/quiz/?id=…).
 * undefined until the URL has been read, null for the bare page (/quiz/).
 * Render `reader` once in the page: reading search params in a static export needs its own Suspense boundary,
 * and keeping it this small means the rest of the page is still in the prerendered HTML.
 */
export function useItemId(): { id: string | null | undefined; reader: ReactNode } {
  const [id, setId] = useState<string | null | undefined>(undefined);
  return {
    id,
    reader: (
      <Suspense fallback={null}>
        <IdFromUrl onId={setId} />
      </Suspense>
    ),
  };
}

function IdFromUrl({ onId }: { onId: (id: string | null) => void }) {
  const id = useSearchParams().get("id") || null;
  useEffect(() => onId(id), [id, onId]);
  return null;
}
