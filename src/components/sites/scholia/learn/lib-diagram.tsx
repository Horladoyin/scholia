"use client";

/*
 * Mermaid, JSXGraph and molecule diagrams (lib/diagram/libs.ts). Each library is loaded when its first
 * diagram appears, and the drawing is redone when the theme or the width changes. Mermaid's SVG is set
 * as markup (Mermaid sanitises it in "strict" mode with DOMPurify): with KaTeX, the only places the app
 * uses dangerouslySetInnerHTML.
 */
import { useEffect, useRef, useState } from "react";
import type { LibType } from "@/lib/diagram/libs";

/** True while the page is in dark mode (follows the theme switch) */
function useDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

export function LibDiagram({ type, code, width, label, onFail }: { type: LibType; code: string; width: number; label: string; onFail: () => void }) {
  const dark = useDark();
  const [svg, setSvg] = useState("");
  const board = useRef<HTMLDivElement>(null);
  const mol = useRef<SVGSVGElement>(null);
  const failed = useRef(onFail);
  failed.current = onFail;
  // Drawn at a stepped width, so resizing doesn't redraw on every pixel
  const w = Math.max(260, Math.min(720, Math.floor(width / 20) * 20));

  useEffect(() => {
    if (!width) return;
    let live = true;
    let free: (() => void) | undefined;
    (async () => {
      const libs = await import("@/lib/diagram/libs");
      const ink = libs.readInk();
      try {
        if (type === "mermaid") {
          const out = await libs.renderMermaid(code, ink);
          if (live) setSvg(out);
        } else if (type === "jsxgraph" && board.current) {
          const el = board.current;
          el.innerHTML = "";
          const drawn = await libs.drawBoard(el, code, ink, w);
          if (live) free = drawn.free;
          else drawn.free();
        } else if (type === "molecule" && mol.current) {
          await libs.drawMolecule(mol.current, code.trim(), dark, Math.min(w, 420));
        }
      } catch (e) {
        console.warn("[Scholia] diagram didn't draw", e);
        if (live) failed.current();
      }
    })();
    return () => {
      live = false;
      free?.();
    };
  }, [type, code, w, dark, width]);

  if (type === "mermaid")
    return svg ? <div className="lib-mermaid" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="lib-wait" aria-hidden />;
  if (type === "jsxgraph") return <div className="lib-board" role="img" aria-label={label}><div ref={board} className="jxgbox" /></div>;
  return (
    <div className="lib-molecule">
      <svg ref={mol} role="img" aria-label={label} />
    </div>
  );
}
