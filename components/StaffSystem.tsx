import React, { useMemo } from 'react';
import { TrebleClef, QuarterNote, EighthNote, BeamedNotes } from './MusicSymbols';

interface StaffSystemProps {
  type: 'animated' | 'content';
  content?: React.ReactNode;
  delay?: number;
  barLines?: boolean;
}

// Visual constants
const LINE_SPACING = 14; 
const STAFF_LINES = [0, 1, 2, 3, 4]; // Top to bottom indices

export const StaffSystem: React.FC<StaffSystemProps> = ({ type, content, delay = 0, barLines = false }) => {
  
  // Memoize random notes for animation
  const animatedNotes = useMemo(() => {
    if (type !== 'animated') return [];
    
    // Create a dense stream of notes for the animation
    const notes = [];
    const count = 6;
    
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      const Component = r > 0.6 ? BeamedNotes : (r > 0.3 ? EighthNote : QuarterNote);
      // Random position on the staff lines (0 is top line, 4 is bottom line)
      // We allow slightly outside (-1 to 5)
      const lineIndex = Math.floor(Math.random() * 7) - 1;
      
      notes.push({
        id: i,
        Component,
        topOffset: lineIndex * (LINE_SPACING / 2), // Position relative to top line
        // Stagger animations
        delay: i * 2 + delay,
        duration: 8 + Math.random() * 4
      });
    }
    return notes;
  }, [type, delay]);

  return (
    <div className="relative w-full py-6 md:py-8 group select-none">
      <div className="relative w-full px-4 md:px-12 h-[100px] flex items-center">
        
        {/* Clef - Fixed Left */}
        <div className="absolute left-2 md:left-6 z-10 text-stone-800 opacity-90">
           <TrebleClef className="h-[90px] w-auto translate-y-[-5px]" />
        </div>

        {/* Staff Lines Container */}
        <div className="w-full relative z-0 flex flex-col justify-center" style={{ gap: `${LINE_SPACING}px` }}>
           {STAFF_LINES.map((i) => (
             <div key={i} className="w-full border-b border-stone-800/80 h-[1px] shadow-[0_1px_0_rgba(255,255,255,0.3)]" />
           ))}
           
           {/* Optional Bar lines for structure */}
           {barLines && (
             <>
               <div className="absolute right-0 top-0 bottom-0 w-[2px] bg-stone-800" />
               <div className="absolute right-[2px] top-0 bottom-0 w-[4px] bg-stone-800" />
             </>
           )}
        </div>

        {/* Animation Layer - Notes Moving Left to Right */}
        {type === 'animated' && (
          <div className="absolute inset-0 overflow-hidden z-20 pointer-events-none mx-16">
            {animatedNotes.map((note) => (
               <div
                 key={note.id}
                 className="animate-traverse text-stone-900 drop-shadow-sm"
                 style={{
                   top: `calc(50% + ${note.topOffset}px - 60px)`, // Adjust centering based on symbol center
                   animationDelay: `${note.delay}s`,
                   animationDuration: `${note.duration}s`,
                   height: '60px',
                   width: '40px'
                 }}
               >
                 <note.Component className="w-full h-full" />
               </div>
            ))}
          </div>
        )}

        {/* Content Layer (Song info) - Fixed on top of lines */}
        {type === 'content' && content && (
           <div className="absolute inset-0 z-30 flex items-center pl-24 md:pl-32 pr-8">
             <div className="w-full transform translate-y-[-6px]">
               {content}
             </div>
           </div>
        )}
      </div>
    </div>
  );
};