# Sheetify Changes (June 23 2026)

## Files modified
- `App.tsx`
- `index.html`
- `hooks/useSheetifyData.ts`
- `hooks/dummyData.ts`
- `components/VexStaff.tsx`
- `package.json` (added html2canvas)

## What changed

### 3D Card hidden
- ThreeCard overlay commented out from the song list area

### Song layout — 3 per row
- Songs now render 3 per staff row instead of 1 per row
- Song title bold, artist name in small sans-serif underneath
- Each row has a VexFlow stave behind it (treble clef, time sig, staff lines — notes hidden via SVG post-processing)

### Left-to-right wipe animation
- Song rows wipe in left to right like the note staves
- Purple glow animation on text fading to black (matches the note glow)
- Animation uses `clip-path` instead of `width` for smoother rendering
- Staggered delay per row

### Demo mode fixed
- Expanded from 5 to 15 mock tracks (medium term), 10 (short), 12 (long)
- Time range selector now works in demo mode — swaps tracks, match types, and sonic score
- Each range has different songs and a different sonic score (72/85/91)

### "For Daft Punk" removed
- Removed the subtitle under the logo that showed the first artist name

### Login/Demo buttons restyled
- Moved inside the paper card
- Styled with serif font, uppercase tracking, box-shadow to match the time range selector

### Share Receipt
- Added html2canvas dependency
- "Share Receipt" button in footer
- On mobile: uses Web Share API (native share to Instagram/Snap/etc)
- On desktop: downloads a PNG of the receipt

### Clickable song titles
- When using real Spotify data, song titles link to `open.spotify.com/track/{id}`
- Opens in new tab
- Demo mode IDs are short so they stay as plain text (no broken links)

### VexStaff `hideNotes` prop
- New prop to render full VexFlow stave but post-process SVG to hide note elements
- Keeps stave lines, treble clef, time signature, and bar lines visible
- Used for song row backgrounds
