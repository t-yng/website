"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

/** Draws the mermaid code blocks in the post. If a block cannot be drawn, its code stays visible. */
export function MermaidDiagrams() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (!resolvedTheme) return;
    let cancelled = false;
    const drawn: { source: HTMLElement; diagram: HTMLElement }[] = [];

    (async () => {
      const { default: mermaid } = await import("mermaid");
      if (cancelled) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        suppressErrorRendering: true,
        theme: resolvedTheme === "dark" ? "dark" : "default",
      });

      const sources = document.querySelectorAll<HTMLElement>("pre[data-mermaid]");
      for (const [i, source] of [...sources].entries()) {
        try {
          const { svg } = await mermaid.render(`mermaid-${resolvedTheme}-${i}`, source.textContent ?? "");
          if (cancelled) return;
          const diagram = document.createElement("div");
          diagram.className = "mermaid-diagram";
          diagram.innerHTML = svg;
          source.after(diagram);
          source.hidden = true;
          drawn.push({ source, diagram });
        } catch (e) {
          console.error("Failed to draw a mermaid diagram", e);
        }
      }
    })().catch((e) => console.error("Failed to load mermaid", e));

    return () => {
      cancelled = true;
      for (const { source, diagram } of drawn) {
        diagram.remove();
        source.hidden = false;
      }
    };
  }, [resolvedTheme]);

  return null;
}
