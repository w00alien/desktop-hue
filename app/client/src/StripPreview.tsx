import { useEffect, useRef, useState } from "react";
import { NUM_LEDS, effects, type RGB } from "shared";

const BLACK: RGB[] = Array.from({ length: NUM_LEDS }, () => [0, 0, 0]);

/**
 * A live illustration of a preset: a line of 36 tiny colour bars animated with
 * the exact same render function the server streams to the strip.
 */
export function StripPreview({
  presetId,
  className = "h-6",
}: {
  presetId: string;
  className?: string;
}) {
  const [colors, setColors] = useState<RGB[]>(BLACK);
  const startRef = useRef(0);

  useEffect(() => {
    const def = effects[presetId];
    if (!def) {
      setColors(BLACK);
      return;
    }
    startRef.current = performance.now();
    let raf = 0;
    let lastDraw = 0;
    const tick = (now: number) => {
      // ~30 fps is plenty for a preview and keeps React light.
      if (now - lastDraw >= 1000 / 30) {
        lastDraw = now;
        setColors(def.render((now - startRef.current) / 1000, NUM_LEDS));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [presetId]);

  return (
    <div
      className={`flex w-full gap-px overflow-hidden rounded ring-1 ring-neutral-800 bg-black/50 ${className}`}
    >
      {colors.map((c, i) => (
        <span
          key={i}
          className="flex-1"
          style={{ backgroundColor: `rgb(${c[0]}, ${c[1]}, ${c[2]})` }}
        />
      ))}
    </div>
  );
}
