# Sheetify — Next Steps

## What this is
A "music receipt" app that connects to Spotify, pulls your top tracks, cross-references them with Timi's 1600+ piano performance catalogue, and renders the results as a visual sheet music receipt. Built with Vite + React 19 + TypeScript.

## Current state (June 23 2026)
- **Standalone Vite app** at `/Users/toni/sheetifyz`
- Spotify OAuth (PKCE) works locally at `http://127.0.0.1:3001`
- Demo mode at `#demo` hash route
- Request Access form collects Spotify emails → stores in timilanding JSON + emails oluwatoniesan@gmail.com
- Songs render 3 per staff row with VexFlow staves behind, purple glow wipe animation
- Share Receipt button (html2canvas → Web Share API on mobile, PNG download on desktop)
- Song titles link to Spotify when using real data
- Rustic paper styling
- 15 song cap
- Timi API: `https://timikeys.up.railway.app/api/v1/performances/search`

## What needs to happen

### 1. Port to timilanding (Next.js)
- Currently a Vite SPA — needs to become a Next.js page at `/sheetify` in timilanding
- Move components: `App.tsx`, `VexStaff.tsx`, `MusicSymbols.tsx`, `StaffSystem.tsx`
- Move services: `spotifyService.ts`, `timiService.ts`
- Move hooks: `useSheetifyData.ts`, `dummyData.ts`
- Move types: `types.ts`
- VexFlow and html2canvas need adding to timilanding's package.json
- Tailwind classes used throughout — timilanding uses inline styles, may need tailwind config
- The `index.html` has custom CSS animations (`animate-reveal`, `animate-glow-notes`, `song-glow-text`, `rustic-paper`) — move to a CSS file or `<style>` block
- Fonts needed: Playfair Display, Cinzel, Monsieur La Doulaise (add to layout or page head)

### 2. API routes (already created in timilanding)
- `src/app/api/sheetify/request-access/route.ts` — stores emails + sends notification
- `src/data/sheetify-requests.json` — flat file storage for access requests
- Consider migrating to Neon (Vercel Postgres) if volume grows

### 3. Spotify Dashboard
- Client ID: `777467180d2245268a539312c57f4696`
- Currently registered redirect URIs: `http://127.0.0.1:3001/` (local)
- **Need to add production URI** once deployed, e.g. `https://timikeys.com/sheetify/`
- Spotify limits to 25 users in dev mode — hence the Request Access flow
- To go beyond 25 users: submit app for Spotify's extension request

### 4. Deployment
- Deploy under timilanding on Vercel (timikeys.com/sheetify)
- Add Spotify redirect URI for production URL
- Test OAuth flow end-to-end on production

### 5. Nice-to-haves
- Persist the 3D card component (currently commented out) — could be a fun visual
- More sonic range detail view
- Save/view past receipts

## Key files
```
sheetifyz/
├── App.tsx                    # Main component — receipt layout, staff rows, share
├── index.html                 # CSS animations, fonts, tailwind CDN
├── types.ts                   # Spotify + Timi types
├── hooks/
│   ├── useSheetifyData.ts     # Auth, data fetching, state management
│   └── dummyData.ts           # Demo mode mock data (3 time ranges)
├── services/
│   ├── spotifyService.ts      # OAuth PKCE, Spotify API calls
│   └── timiService.ts         # Timi API, matching logic, sonic range
├── components/
│   ├── VexStaff.tsx           # VexFlow music notation renderer
│   ├── MusicSymbols.tsx       # Coda symbol SVG
│   ├── StaffSystem.tsx        # (unused currently)
│   └── ThreeCard.tsx          # 3D card (commented out)
├── CHANGES.md                 # Changelog from this session
└── TODO.md                    # This file

timilanding/ (related files)
├── src/app/api/sheetify/request-access/route.ts  # Access request API
└── src/data/sheetify-requests.json               # Stored requests
```
