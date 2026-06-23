import { SpotifyAlbum, SpotifyArtist, TimiVideo, SonicAnalysisResult, SonicPole } from '../types';

// ============================================================================
// 1. DATA FETCHING
// ============================================================================

export async function fetchTimiSongs(): Promise<TimiVideo[]> {
    try {
        const res = await fetch('https://timikeys.up.railway.app/api/v1/performances/search?page=1&limit=3000');
        const json = await res.json();
        return json.data?.data || [];
    } catch (e) {
        console.error("Timi API Error", e);
        return [];
    }
}

/**
 * Hydrates albums with their full tracklist to find deep cuts.
 */
export async function hydrateAlbumTracks(token: string, albums: SpotifyAlbum[]): Promise<SpotifyAlbum[]> {
    // Only process top 10 albums to save bandwidth, as per original logic
    const topAlbums = albums.slice(0, 10);

    const hydrated = await Promise.all(topAlbums.map(async (album) => {
        try {
            const res = await fetch(`https://api.spotify.com/v1/albums/${album.id}/tracks?limit=50`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await res.json();
            // We extend the album object dynamically.
            // In a strict type environment, we might want a new interface like HydratedSpotifyAlbum.
            // For now, we'll cast or just assume the consumer knows about 'fullTrackList' if we extended the type,
            // but to keep it simple with existing types, we might just attach it if we added it to the type, 
            // or return a slightly different structure.
            // The original logic returns the album object + fullTrackList.
            // Let's assume we can attach it (casting as any temporarily or updating type if needed).
            // But better: let's update SpotifyAlbum type or just use an intersection type here.

            // For this implementation, I will assume we extend the object. 
            // To be type-safe, we should probably update types.ts to include optional fullTrackList on SpotifyAlbum,
            // OR return an intersection type. I'll stick to the original logic's intent.
            return { ...album, fullTrackList: data.items || [] };
        } catch (e) {
            console.warn(`Could not fetch tracks for ${album.name}`, e);
            return { ...album, fullTrackList: [] };
        }
    }));

    // Concatenate with the rest of the albums (un-hydrated)
    // Note: The rest won't have fullTrackList.
    return [...hydrated, ...albums.slice(10)] as any[]; // casting to any[] to avoid strict type errors for now, or we update types.
}


// ============================================================================
// 2. MATCHING LOGIC
// ============================================================================

/**
 * Normalizes strings for fuzzy matching.
 */
export function cleanString(str: string): string {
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
 * Groups Timi's covers by song name to handle multiple versions.
 */
export function groupCoversBySong(covers: TimiVideo[]): { displayName: string, versions: string[] }[] {
    const grouped: Record<string, { displayName: string, versions: string[] }> = {};

    covers.forEach(cover => {
        const key = cleanString(cover.songName);
        if (!grouped[key]) {
            grouped[key] = {
                displayName: cover.songName,
                versions: []
            };
        }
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
export function findMatchesForTrack(track: import('../types').SpotifyTrack, timiSongs: TimiVideo[]) {
    // 1. Exact Name + ID Match
    const directMatches = timiSongs.filter(t => {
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
    const artistMatches = timiSongs.filter(t => {
        const tArtist = t.artistName.toLowerCase();
        return track.artists.some(a => tArtist.includes(a.name.toLowerCase()));
    }).filter(t => !directMatches.includes(t));

    // Sort Priority: Lead Artist > Feature
    artistMatches.sort((a, b) => {
        const tName = track.artists[0]?.name.toLowerCase() || "";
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


// ============================================================================
// 3. SONIC RANGE ANALYSIS
// ============================================================================

export function calculateSonicRange(userArtists: SpotifyArtist[]): SonicAnalysisResult {
    const poles: Record<string, string[]> = {
        'Organic/Folk': ['folk', 'acoustic', 'country', 'singer-songwriter', 'americana'],
        'Electronic': ['edm', 'house', 'techno', 'dance', 'hyperpop', 'synth'],
        'Urban': ['rap', 'hip hop', 'r&b', 'soul', 'trap', 'drill'],
        'Heavy': ['rock', 'metal', 'punk', 'grunge', 'indie rock'],
        'Atmospheric': ['ambient', 'classical', 'jazz', 'cinematic', 'lo-fi']
    };

    const selected: SonicPole[] = [];
    const usedIds = new Set<string>();
    const poleMatches: Record<string, SpotifyArtist[]> = {};

    // Group user's artists into poles
    userArtists.forEach(artist => {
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
        userArtists.forEach(artist => {
            if (selected.length >= 5) return;
            if (!usedIds.has(artist.id)) {
                selected.push({ artist, vibe: artist.genres[0] || 'Pop' });
                usedIds.add(artist.id);
            }
        });
    }

    return {
        score: Math.min(100, (selected.length / 5) * 100),
        artists: selected.slice(0, 5)
    };
}
