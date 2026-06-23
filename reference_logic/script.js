/**
 * SHEETIFY CORE LOGIC
 * -------------------
 * This script handles Auth (PKCE), Data Fetching (Spotify + Timi API), 
 * Matching Logic (Fuzzy string matching), and HTML Rendering.
 * 
 * [LLM NOTE]: If porting to React/Next.js:
 * 1. Move 'state' to a proper State Management (Redux/Zustand/Context).
 * 2. 'updateDashboard' is your main useEffect/Action.
 * 3. 'render' functions should be converted to JSX Components.
 * 4. Auth flow should likely be handled by NextAuth.js or similar library.
 */

// --- CONFIGURATION ---
const CLIENT_ID = '777467180d2245268a539312c57f4696';
const SCOPES = 'user-top-read';
// [LLM NOTE]: Ensure this URI matches the environment (Localhost vs Production)
const REDIRECT_URI = 'http://127.0.0.1:8080/index.html';

// --- GLOBAL STATE ---
let state = {
    token: null,
    timiSongs: [],      // Full database of Timi's covers
    userTracks: [],     // User's top tracks (Spotify)
    userArtists: [],    // User's top artists (Spotify)
    userAlbums: [],     // Calculated top albums
    timeRange: 'medium_term',
    dataType: 'tracks', // Current tab: 'tracks', 'albums', 'artists'
    viewMode: 'matches',// 'matches' (only hits) or 'all' (history)
    sonicData: null     // Analysis result for diversity
};

// ============================================================================
// 1. AUTHENTICATION (PKCE FLOW)
// ============================================================================
// [LLM NOTE]: Spotify deprecated Implicit Grant for new apps. 
// We must use PKCE (Proof Key for Code Exchange).

function generateRandomString(length) {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < length; i++) text += possible.charAt(Math.floor(Math.random() * possible.length));
    return text;
}

async function generateCodeChallenge(codeVerifier) {
    const data = new TextEncoder().encode(codeVerifier);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode.apply(null, [...new Uint8Array(digest)]))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function loginWithSpotify() {
    const codeVerifier = generateRandomString(128);
    const codeChallenge = await generateCodeChallenge(codeVerifier);

    // Store verifier locally to validate on callback
    localStorage.setItem('pkce_verifier', codeVerifier);

    const authUrl = `https://accounts.spotify.com/authorize?response_type=code&client_id=${CLIENT_ID}&scope=${encodeURIComponent(SCOPES)}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge_method=S256&code_challenge=${codeChallenge}`;
    window.location.href = authUrl;
}

async function handleRedirect() {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');

    if (code) {
        const codeVerifier = localStorage.getItem('pkce_verifier');
        const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code: code,
            redirect_uri: REDIRECT_URI,
            client_id: CLIENT_ID,
            code_verifier: codeVerifier
        });

        try {
            const response = await fetch('https://accounts.spotify.com/api/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body
            });

            if (!response.ok) throw new Error(await response.text());

            const data = await response.json();
            localStorage.setItem('spotifyToken', data.access_token);

            // Clean URL bar
            window.history.replaceState({}, document.title, window.location.pathname);
            return data.access_token;
        } catch (err) {
            console.error('Auth Error:', err);
        }
    }
    return localStorage.getItem('spotifyToken');
}

function logout() {
    localStorage.removeItem('spotifyToken');
    localStorage.removeItem('pkce_verifier');
    window.location.href = window.location.pathname;
}

// ============================================================================
// 2. DATA FETCHING SERVICES
// ============================================================================

async function fetchSpotifyData(token, endpoint, params = '') {
    const res = await fetch(`https://api.spotify.com/v1/me/top/${endpoint}?limit=50&${params}`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 401) { logout(); return []; }
    const data = await res.json();
    return data.items || [];
}

/**
 * [LLM NOTE]: This function solves the "Full Album" issue.
 * We fetch the actual tracklist for the user's top albums.
 * Limit to top 10 to avoid hitting API rate limits.
 */
async function hydrateAlbumTracks(token, albums) {
    // Only process top 10 albums to save bandwidth
    const topAlbums = albums.slice(0, 10);

    const hydrated = await Promise.all(topAlbums.map(async (album) => {
        try {
            const res = await fetch(`https://api.spotify.com/v1/albums/${album.id}/tracks?limit=50`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            // Attach the full tracklist to the album object
            return { ...album, fullTrackList: data.items || [] };
        } catch (e) {
            console.warn(`Could not fetch tracks for ${album.name}`, e);
            return { ...album, fullTrackList: [] };
        }
    }));

    // Concatenate with the rest of the albums (un-hydrated)
    return [...hydrated, ...albums.slice(10)];
}

async function fetchTimiSongs() {
    if (state.timiSongs.length > 0) return state.timiSongs;
    try {
        const res = await fetch('https://timikeys.up.railway.app/api/v1/performances/search?page=1&limit=3000');
        const json = await res.json();
        state.timiSongs = json.data?.data || [];
        return state.timiSongs;
    } catch (e) {
        console.error("Timi API Error", e);
        return [];
    }
}

// ============================================================================
// 3. LOGIC & MATCHING UTILITIES
// ============================================================================

/**
 * Normalizes strings for fuzzy matching.
 * Removes features, text in brackets, and hyphens.
 */
function cleanString(str) {
    if (!str) return "";
    return str.toLowerCase()
        .replace(/\(.*\)/g, '')
        .replace(/\[.*\]/g, '')
        .replace(/-.*/g, '')
        .replace(/feat\..*/g, '')
        .replace(/ft\..*/g, '')
        .trim();
}

/**
 * [LLM NOTE]: New Helper to handle "Multiple Versions".
 * Takes an array of raw Timi matches and consolidates duplicates.
 * Returns: [{ name: "Song A", versions: [link1, link2] }]
 */
function groupCoversBySong(covers) {
    const grouped = {};

    covers.forEach(cover => {
        const key = cleanString(cover.songName); // Key is cleaned name
        if (!grouped[key]) {
            grouped[key] = {
                displayName: cover.songName, // Keep original name for display
                versions: []
            };
        }
        // Avoid duplicate links
        if (!grouped[key].versions.includes(cover.tiktokVideoLink)) {
            grouped[key].versions.push(cover.tiktokVideoLink);
        }
    });

    return Object.values(grouped);
}

/**
 * Core matching logic for a Track.
 * Returns { type: 'exact'|'artist'|'none', matches: [GroupedObjects] }
 */
function findMatchesForTrack(track) {
    // 1. Exact Name + ID Match
    const directMatches = state.timiSongs.filter(t => {
        if (t.spotifyId === track.id) return true;
        const tName = cleanString(t.songName);
        const uName = cleanString(track.name);
        const tArtist = t.artistName.toLowerCase();

        // Ensure artist matches to avoid covers with same name by diff artist
        const hasArtist = track.artists.some(a => tArtist.includes(a.name.toLowerCase()));

        // Logic: Exact string match OR significant substring match (len > 3)
        return hasArtist && (tName === uName || (tName.length > 3 && uName.includes(tName)) || (uName.length > 3 && tName.includes(uName)));
    });

    // 2. Artist Match (Fallback)
    // Filter out songs that were already matched directly
    const artistMatches = state.timiSongs.filter(t => {
        const tArtist = t.artistName.toLowerCase();
        return track.artists.some(a => tArtist.includes(a.name.toLowerCase()));
    }).filter(t => !directMatches.includes(t));

    // Sort Priority: Lead Artist > Feature
    artistMatches.sort((a, b) => {
        const tName = track.artists[0].name.toLowerCase();
        const startA = a.artistName.toLowerCase().startsWith(tName);
        const startB = b.artistName.toLowerCase().startsWith(tName);
        // If A starts with artist name and B doesn't, A comes first
        return (startA === startB) ? 0 : startA ? -1 : 1;
    });

    // 3. Return Grouped Data
    // We group direct matches to handle multiple versions
    const groupedDirect = groupCoversBySong(directMatches);
    const groupedArtist = groupCoversBySong(artistMatches);

    return {
        type: groupedDirect.length > 0 ? 'exact' : (groupedArtist.length > 0 ? 'artist' : 'none'),
        // If exact match exists, show those. Else show top 3 artist matches.
        matches: groupedDirect.length > 0 ? groupedDirect : groupedArtist.slice(0, 3)
    };
}

/**
 * Derives Album objects from Top Tracks + Hydrates them.
 */
async function processAlbums(token, tracks) {
    const albumMap = {};

    // 1. Aggregate from User Tracks
    tracks.forEach(track => {
        const a = track.album;
        if (!albumMap[a.id]) {
            albumMap[a.id] = { ...a, count: 0, artist: a.artists[0], matchedTracks: [] };
        }
        albumMap[a.id].count++;
        // Track unique songs user listened to
        if (!albumMap[a.id].matchedTracks.find(t => t.id === track.id)) {
            albumMap[a.id].matchedTracks.push(track);
        }
    });

    let albums = Object.values(albumMap).sort((a, b) => b.count - a.count);

    // 2. Hydrate with full tracklists (API call)
    // This enables us to see matches for songs the user DOESN'T listen to,
    // but exist on their favorite albums.
    albums = await hydrateAlbumTracks(token, albums);

    return albums;
}

/**
 * 5-Pole Sonic Spectrum Analysis
 */
function calculateSonicRange() {
    const poles = {
        'Organic/Folk': ['folk', 'acoustic', 'country', 'singer-songwriter', 'americana'],
        'Electronic': ['edm', 'house', 'techno', 'dance', 'hyperpop', 'synth'],
        'Urban': ['rap', 'hip hop', 'r&b', 'soul', 'trap', 'drill'],
        'Heavy': ['rock', 'metal', 'punk', 'grunge', 'indie rock'],
        'Atmospheric': ['ambient', 'classical', 'jazz', 'cinematic', 'lo-fi']
    };

    const selected = [];
    const usedIds = new Set();
    const poleMatches = {};

    // Group users artists into poles
    state.userArtists.forEach(artist => {
        const genres = artist.genres.join(' ');
        for (const [pole, keywords] of Object.entries(poles)) {
            if (keywords.some(k => genres.includes(k))) {
                if (!poleMatches[pole]) poleMatches[pole] = [];
                poleMatches[pole].push(artist);
            }
        }
    });

    // Select one representative from each pole
    Object.keys(poles).forEach(pole => {
        if (poleMatches[pole]) {
            const candidate = poleMatches[pole].find(a => !usedIds.has(a.id));
            if (candidate) {
                selected.push({ artist: candidate, vibe: pole });
                usedIds.add(candidate.id);
            }
        }
    });

    // Fill remaining spots if < 5
    if (selected.length < 5) {
        state.userArtists.forEach(artist => {
            if (selected.length >= 5) return;
            if (!usedIds.has(artist.id)) {
                selected.push({ artist, vibe: artist.genres[0] || 'Pop' });
                usedIds.add(artist.id);
            }
        });
    }

    state.sonicData = {
        score: Math.min(100, (selected.length / 5) * 100),
        artists: selected.slice(0, 5)
    };
}


// ============================================================================
// 4. MAIN CONTROLLER & UI UPDATES
// ============================================================================

async function updateDashboard() {
    // UI Loading State
    document.getElementById('loading-indicator').classList.remove('hidden');
    document.getElementById('results-container').innerHTML = '';
    document.getElementById('stats-bar').classList.add('hidden');

    // 1. Fetch Spotify Data
    // [LLM NOTE]: We fetch both tracks and artists regardless of view to support Sonic Analysis
    state.userTracks = await fetchSpotifyData(state.token, 'tracks', `time_range=${state.timeRange}`);
    state.userArtists = await fetchSpotifyData(state.token, 'artists', `time_range=${state.timeRange}`);

    // 2. Process Albums
    state.userAlbums = await processAlbums(state.token, state.userTracks);

    // 3. Fetch Timi DB
    if (state.timiSongs.length === 0) await fetchTimiSongs();

    // 4. Run Analysis
    calculateSonicRange();
    render();

    // UI Finish State
    document.getElementById('loading-indicator').classList.add('hidden');
    document.getElementById('stats-bar').classList.remove('hidden');
}

function render() {
    const container = document.getElementById('results-container');
    let html = '';
    let matchCount = 0;

    // --- RENDER SONIC BAR ---
    if (state.sonicData) {
        const s = state.sonicData;
        document.getElementById('diversity-score').innerText = `${Math.round(s.score)}%`;
        document.getElementById('sonic-artists').innerHTML = s.artists.map(a => `
            <div class="bg-white/10 p-2 rounded-lg text-center h-full flex flex-col justify-center">
                <img src="${a.artist.images[0]?.url}" class="w-12 h-12 rounded-full mx-auto mb-2 object-cover border-2 border-white/10">
                <p class="text-[9px] uppercase font-bold text-purple-400 mb-0.5 truncate">${a.vibe}</p>
                <p class="text-[10px] font-bold leading-tight line-clamp-2">${a.artist.name}</p>
            </div>
        `).join('');
    }

    // --- RENDER CARDS ---
    const items = [];

    // CASE 1: TRACKS TAB
    if (state.dataType === 'tracks') {
        state.userTracks.forEach(track => {
            const matches = findMatchesForTrack(track);
            if (matches.type !== 'none') matchCount++;

            if (state.viewMode === 'all' || matches.type !== 'none') {
                items.push({ ...matches, data: track });
            }
        });
        html = items.map(i => createTrackCard(i)).join('');

        // CASE 2: ALBUMS TAB
    } else if (state.dataType === 'albums') {
        state.userAlbums.forEach(album => {
            // A. Check for covers of songs the user listened to (User History)
            // B. Check for covers of songs in the FULL tracklist (Hydrated Data)

            const coversOnAlbum = [];

            // Use fullTrackList if available (hydrated), otherwise fallback to matchedTracks
            const sourceTracks = album.fullTrackList.length > 0 ? album.fullTrackList : album.matchedTracks;

            sourceTracks.forEach(track => {
                // Check if Timi covered this specific track
                const match = state.timiSongs.find(t =>
                    cleanString(t.songName) === cleanString(track.name)
                );

                if (match) {
                    // Logic to avoid duplicates if user listened to it AND it's in full list
                    if (!coversOnAlbum.find(c => c.name === track.name)) {
                        coversOnAlbum.push({
                            name: track.name,
                            link: match.tiktokVideoLink,
                            // If it's in user's top tracks, mark as 'user-played'
                            isUserTop: album.matchedTracks.some(mt => mt.id === track.id)
                        });
                    }
                }
            });

            // Group multiple versions for album view
            // (Simple grouping for album card to save space)
            const groupedCovers = [];
            // ... (Simple logic: just show list. Detailed grouping happens in groupCoversBySong)

            const hasContent = coversOnAlbum.length > 0;
            if (hasContent) matchCount++;

            if (state.viewMode === 'all' || hasContent) {
                items.push({
                    data: album,
                    albumCovers: coversOnAlbum
                });
            }
        });
        html = items.map(i => createAlbumCard(i)).join('');

        // CASE 3: ARTISTS TAB
    } else {
        state.userArtists.forEach(artist => {
            let covers = state.timiSongs.filter(t => t.artistName.toLowerCase().includes(artist.name.toLowerCase()));
            const grouped = groupCoversBySong(covers); // Deduplicate versions

            const type = grouped.length > 0 ? 'artist_match' : 'none';
            if (type !== 'none') matchCount++;

            if (state.viewMode === 'all' || type !== 'none') {
                items.push({ data: artist, type, covers: grouped.slice(0, 5) });
            }
        });
        html = items.map(i => createArtistCard(i)).join('');
    }

    container.innerHTML = html;
    document.getElementById('match-count').innerText = matchCount;
    document.getElementById('no-results').classList.toggle('hidden', html.length > 0);
}


// ============================================================================
// 5. HTML GENERATORS (UI COMPONENTS)
// ============================================================================
// [LLM NOTE]: In React, these would be components (<TrackCard />, <Button />)

function renderActionButtons(versions, labelName) {
    if (versions.length === 0) return '';

    // Single Version
    if (versions.length === 1) {
        return `<a href="${versions[0]}" target="_blank" class="text-xs bg-white/10 hover:bg-purple-600 text-white px-2 py-1 rounded transition truncate max-w-full block mb-1">
            ▶ Watch ${labelName}
        </a>`;
    }

    // Multiple Versions (Dropdown/Details logic)
    // We use a <details> HTML element for native dropdown behavior
    const links = versions.map((v, i) =>
        `<a href="${v}" target="_blank" class="block text-xs p-2 hover:bg-white/10 border-b border-white/5 last:border-0 text-left">
            Version ${i + 1}
        </a>`
    ).join('');

    return `
    <details class="group relative mb-1">
        <summary class="list-none cursor-pointer text-xs bg-white/10 hover:bg-purple-600 text-white px-2 py-1 rounded transition flex justify-between items-center">
            <span>▶ Watch ${labelName} (${versions.length})</span>
            <span class="text-[8px] opacity-50">▼</span>
        </summary>
        <div class="mt-1 bg-black/50 rounded border border-white/10 overflow-hidden">
            ${links}
        </div>
    </details>`;
}

function createTrackCard(item) {
    const { data: track, type, matches } = item;
    const badge = type === 'exact' ? 'bg-green-500 text-black' : 'bg-blue-500 text-white';

    let footer = '';
    if (type !== 'none') {
        // 'matches' is an array of grouped objects: { displayName, versions: [] }
        const buttons = matches.map(m => renderActionButtons(m.versions, m.displayName)).join('');
        footer = `<div class="mt-3 pt-3 border-t border-white/10 flex flex-col gap-1">${buttons}</div>`;
    }

    return `
    <div class="bg-white/5 border border-white/10 p-4 rounded-xl hover:bg-white/10 transition flex flex-col">
        <div class="flex gap-4 items-center mb-2">
            <img src="${track.album.images[0]?.url}" class="w-14 h-14 rounded-lg shadow-lg">
            <div class="min-w-0">
                ${type !== 'none' ? `<span class="${badge} px-2 py-0.5 rounded text-[10px] font-bold block w-fit mb-1">${type === 'exact' ? 'SONG MATCH' : 'ARTIST MATCH'}</span>` : ''}
                <h3 class="font-bold truncate text-white text-sm w-full">${track.name}</h3>
                <p class="text-xs text-slate-400">${track.artists[0].name}</p>
            </div>
        </div>
        ${footer}
    </div>`;
}

function createAlbumCard(item) {
    const { data: album, albumCovers } = item;

    // Sort covers: User history first, then deep cuts
    albumCovers.sort((a, b) => (a.isUserTop === b.isUserTop) ? 0 : a.isUserTop ? -1 : 1);

    const songList = albumCovers.map(c => {
        // Highlight logic
        const bgClass = c.isUserTop ? 'bg-green-500/20 text-green-300' : 'bg-white/5 text-slate-300';
        return `<a href="${c.link}" target="_blank" class="flex justify-between items-center text-xs ${bgClass} p-1.5 rounded hover:bg-purple-500/30 transition mb-1">
            <span class="truncate font-bold">${c.isUserTop ? '★ ' : ''}${c.name}</span>
            <span class="text-[9px] bg-black/30 px-1 rounded">WATCH</span>
        </a>`;
    }).join('');

    return `
    <div class="bg-white/5 border border-white/10 p-4 rounded-xl hover:bg-white/10 transition">
        <div class="flex gap-4 items-start mb-3">
             <img src="${album.images[0]?.url}" class="w-16 h-16 rounded-lg shadow-lg object-cover">
             <div class="min-w-0">
                <h3 class="font-bold truncate text-white text-md">${album.name}</h3>
                <p class="text-xs text-slate-400">${album.artist.name}</p>
                <span class="text-[10px] bg-white/10 px-1.5 py-0.5 rounded mt-1 inline-block">${album.count} top tracks</span>
             </div>
        </div>
        ${songList ?
            `<div class="bg-black/20 rounded-lg p-2 mb-1">
                <p class="text-[9px] uppercase font-bold text-slate-500 mb-1">Timi covers on this album:</p>
                <div class="flex flex-col">${songList}</div>
            </div>`
            :
            `<div class="text-xs text-slate-500 italic mt-2">No direct covers found on this album.</div>`
        }
    </div>`;
}

function createArtistCard(item) {
    const { data: artist, type, covers } = item;
    let footer = '';
    if (type === 'artist_match') {
        const buttons = covers.map(m => renderActionButtons(m.versions, m.displayName)).join('');
        footer = `<div class="mt-3 pt-3 border-t border-white/10 flex flex-col gap-1">${buttons}</div>`;
    }

    return `
    <div class="bg-white/5 border border-white/10 p-4 rounded-xl hover:bg-white/10 transition">
        <div class="flex items-center gap-4 mb-3">
            <img src="${artist.images[0]?.url}" class="w-16 h-16 rounded-full object-cover shadow-lg">
            <div class="min-w-0">
                <h3 class="font-bold truncate text-white">${artist.name}</h3>
                <p class="text-xs text-slate-400 capitalize truncate">${artist.genres.slice(0, 2).join(', ')}</p>
            </div>
        </div>
        ${footer}
    </div>`;
}

// ============================================================================
// 6. INITIALIZATION & HANDLERS
// ============================================================================

function changeTimeRange(range) {
    state.timeRange = range;
    ['short', 'medium', 'long'].forEach(t => {
        const btn = document.getElementById(`btn-${t}`);
        if (range.startsWith(t)) btn.classList.add('active', 'bg-purple-600/20', 'border-purple-500', 'text-white');
        else btn.classList.remove('active', 'bg-purple-600/20', 'border-purple-500', 'text-white');
    });
    updateDashboard();
}

function changeDataType(type) {
    state.dataType = type;
    ['tracks', 'albums', 'artists'].forEach(t => {
        const btn = document.getElementById(`type-${t}`);
        if (type === t) { btn.classList.replace('text-slate-400', 'bg-purple-600'); btn.classList.replace('hover:text-white', 'text-white'); btn.classList.add('active'); }
        else { btn.classList.replace('bg-purple-600', 'text-slate-400'); btn.classList.replace('text-white', 'hover:text-white'); btn.classList.remove('active'); }
    });
    updateDashboard();
}

function toggleView(mode) {
    state.viewMode = mode;
    const btnMatch = document.getElementById('view-matches');
    const btnAll = document.getElementById('view-all');
    if (mode === 'matches') {
        btnMatch.classList.replace('text-slate-400', 'bg-purple-600'); btnMatch.classList.add('text-white');
        btnAll.classList.replace('text-white', 'text-slate-400'); btnAll.classList.remove('bg-slate-700');
    } else {
        btnMatch.classList.replace('bg-purple-600', 'text-slate-400'); btnMatch.classList.remove('text-white');
        btnAll.classList.replace('text-slate-400', 'text-white'); btnAll.classList.add('bg-slate-700');
    }
    render();
}

function toggleSonicRange() {
    document.getElementById('sonic-range-display').classList.toggle('hidden');
}

async function init() {
    state.token = await handleRedirect();
    if (state.token) {
        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('dashboard-screen').classList.remove('hidden');
        updateDashboard();
    } else {
        document.getElementById('login-screen').classList.remove('hidden');
    }
}

// Start App
init();