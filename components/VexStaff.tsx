import React, { useEffect, useRef } from 'react';
import { Factory } from 'vexflow';

interface VexStaffProps {
  width?: number;
  clef?: string;
  timeSignature?: string;
  delay?: number;
  seed?: number;
  sonicScore?: number;
  backgroundOnly?: boolean;
  hideNotes?: boolean;
}

// Collections of note patterns to switch between when "Match Your Taste" is clicked
const PATTERNS = {
  top: [
    ['C5/8, B4/8, A4/16, G4/16, F4/16, E4/16, D4/q, C4/q', 'F4/h, G4/h'],
    ['E5/8, D5/8, C5/16, B4/16, A4/16, G4/16, F4/q, E4/q', 'A4/h, B4/h'],
    ['G4/8, A4/8, B4/16, C5/16, D5/16, E5/16, F5/q, G5/q', 'E5/h, C5/h'],
  ],
  bottom: [
    ['C4/q, E4/q, G4/8, A4/8, B4/q', 'C5/h, B4/h'],
    ['A3/q, C4/q, E4/8, F4/8, G4/q', 'A4/h, G4/h'],
    ['F4/q, A4/q, C5/8, B4/8, A4/q', 'G4/h, F4/h'],
  ]
};

export const VexStaff: React.FC<VexStaffProps> = ({
  width = 800,
  clef = 'treble',
  timeSignature = '4/4',
  delay = 0,
  seed = 0,
  sonicScore = 50,
  backgroundOnly = false,
  hideNotes = false,
}) => {
  const staticContainerRef = useRef<HTMLDivElement>(null);
  const animatedContainerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Helper to draw a VexFlow system
  const drawSystem = (element: HTMLElement, includeNotes: boolean, patternIndex: number) => {
    element.innerHTML = '';

    try {
      const vf = new Factory({
        renderer: { elementId: element as any, width: width, height: 140 }
      });

      const score = vf.EasyScore();
      const system = vf.System({ width: width });

      // Determine which notes to use based on seed
      const isTop = delay < 1;
      const collection = isTop ? PATTERNS.top : PATTERNS.bottom;
      // Cycle through patterns based on seed and sonicScore
      // Basic logic: Use sonicScore to offset the pattern choice
      const scoreOffset = Math.floor(sonicScore / 33);
      const patternIndexChoice = patternIndex + scoreOffset;
      const pattern = collection[patternIndexChoice % collection.length];

      // Set context for EasyScore
      score.set({ time: '4/4' });

      // Measure 1
      let voices1 = [];
      if (includeNotes) {
        voices1.push(score.voice(score.notes(pattern[0], { stem: 'auto' })));
      } else {
        // For background, we just want the stave, but VexFlow often needs voices to layout correctly.
        // We will draw the full thing in background too, but since the foreground covers it,
        // it doesn't matter much. However, to be cleaner, we can try empty voices or GhostNotes if needed.
        // Actually, drawing the EXACT same thing in background ensures perfect alignment of lines.
        // The foreground wipe will then just "reveal" the coloring.
        voices1.push(score.voice(score.notes(pattern[0], { stem: 'auto' })));
      }

      system.addStave({ voices: voices1 })
        .addClef(clef)
        .addTimeSignature(timeSignature);

      // Measure 2
      let voices2 = [];
      if (includeNotes) {
        voices2.push(score.voice(score.notes(pattern[1], { stem: 'auto' })));
      } else {
        voices2.push(score.voice(score.notes(pattern[1], { stem: 'auto' })));
      }

      system.addStave({ voices: voices2 });

      vf.draw();

    } catch (e) {
      console.error("VexFlow Rendering Error:", e);
    }
  };

  useEffect(() => {
    if (width < 100) return;
    if (!staticContainerRef.current || !animatedContainerRef.current) return;

    // Draw both layers with full notes (ensures correct spacing/alignment)
    drawSystem(staticContainerRef.current, true, seed + sonicScore);
    drawSystem(animatedContainerRef.current, true, seed + sonicScore);

    // For the static background layer, hide note elements but keep stave lines, clef, and time sig.
    // Strategy: VexFlow renders stave lines as wide rect elements. Clef and time sig are paths
    // in the first ~80px. Notes/stems/beams/flags are smaller paths further right.
    // We hide all paths/rects that look like notes by checking their bounding box width.
    const staticSvg = staticContainerRef.current.querySelector('svg');
    if (staticSvg) {
      const allElements = staticSvg.querySelectorAll('path, rect');
      const staveLineThreshold = width * 0.3;
      allElements.forEach((el: SVGElement) => {
        try {
          const bbox = (el as SVGGraphicsElement).getBBox();
          // Stave lines are rects that span a large portion of the width
          // Clef/time sig paths are clustered in x < 80 and are tall/complex
          // Note elements are small paths scattered across the stave
          const isStaveLine = el.tagName === 'rect' && bbox.width > staveLineThreshold;
          const isClefOrTimeSig = bbox.x < 80;
          const isBarLine = el.tagName === 'rect' && bbox.width < 3 && bbox.height > 30;
          if (!isStaveLine && !isClefOrTimeSig && !isBarLine) {
            el.setAttribute('opacity', '0');
          }
        } catch (e) {
          // getBBox can fail on hidden elements
        }
      });
    }

    // If hideNotes is set, also hide notes in the animated layer
    if (hideNotes) {
      const animSvg = animatedContainerRef.current.querySelector('svg');
      if (animSvg) {
        const allElements = animSvg.querySelectorAll('path, rect');
        const staveLineThreshold = width * 0.3;
        allElements.forEach((el: SVGElement) => {
          try {
            const bbox = (el as SVGGraphicsElement).getBBox();
            const isStaveLine = el.tagName === 'rect' && bbox.width > staveLineThreshold;
            const isClefOrTimeSig = bbox.x < 80;
            const isBarLine = el.tagName === 'rect' && bbox.width < 3 && bbox.height > 30;
            if (!isStaveLine && !isClefOrTimeSig && !isBarLine) {
              el.setAttribute('opacity', '0');
            }
          } catch (e) {}
        });
      }
    }

  }, [width, clef, timeSignature, delay, seed, hideNotes]);

  return (
    <div className="relative h-[140px]" style={{ width: width }}>
      {/* Static Background Layer (Stave Lines Only) */}
      <div
        ref={staticContainerRef}
        className="absolute inset-0 z-0 opacity-40 grayscale"
      />

      {/* Animated Foreground Layer (Notes + Stave Lines repeated) */}
      <div
        key={seed}
        ref={wrapperRef}
        className="absolute inset-0 z-10 animate-reveal animate-glow-notes"
        style={{
          animationDelay: `${delay}s`,
        }}
      >
        <div ref={animatedContainerRef} className="origin-left" />
      </div>
    </div>
  );
};
