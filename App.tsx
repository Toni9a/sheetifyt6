import React, { useRef, useEffect, useState } from 'react';
import html2canvas from 'html2canvas';
import { useSheetifyData } from './hooks/useSheetifyData';
import { Song, AppState } from './types';
import { Loader2, Sparkles, LogIn, Share2, Download } from 'lucide-react';
import { VexStaff } from './components/VexStaff';
import { CodaSymbol } from './components/MusicSymbols';
import { ThreeCard } from './components/ThreeCard';

interface SongItem { title: string; artist: string; key?: string; spotifyId?: string }

const StaffRow: React.FC<{ songs: SongItem[]; startIndex: number; rowIndex: number; slabWidth: number; timeSignature: string; sonicScore: number; musicSeed: number }> = ({ songs, startIndex, rowIndex, slabWidth, timeSignature, sonicScore, musicSeed }) => {
  const revealDelay = 0.5 + rowIndex * 0.8;

  return (
    <div className="relative w-full z-0" style={{ height: '140px' }}>
      {/* VexFlow staff — rendered with notes, then notes hidden via post-processing */}
      <div className="absolute inset-0 z-0 pointer-events-none song-staff-bg">
        <VexStaff
          width={slabWidth}
          delay={999}
          timeSignature={timeSignature}
          seed={musicSeed + rowIndex + startIndex}
          sonicScore={sonicScore}
          hideNotes
        />
      </div>

      {/* Songs — left-to-right wipe with purple glow */}
      <div
        key={`row-${startIndex}-${musicSeed}`}
        className="absolute inset-0 z-10 flex items-center justify-center animate-reveal"
        style={{ animationDelay: `${revealDelay}s` }}
      >
        <div
          className="w-full grid gap-2 items-center"
          style={{ gridTemplateColumns: `repeat(${songs.length}, 1fr)`, paddingLeft: '80px', paddingRight: '16px' }}
        >
          {songs.map((song, i) => (
            <div key={i} className="flex flex-col items-start justify-center">
              <div className="flex items-baseline gap-2 text-halo">
                <span className="font-mono text-xs text-stone-400">#{startIndex + i + 1}</span>
                {song.spotifyId && song.spotifyId.length > 5 ? (
                <a
                  href={`https://open.spotify.com/track/${song.spotifyId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm md:text-lg font-bold tracking-tight font-serif song-glow-text hover:underline cursor-pointer"
                  style={{ animationDelay: `${revealDelay}s` }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {song.title}
                </a>
              ) : (
                <span
                  className="text-sm md:text-lg font-bold tracking-tight font-serif song-glow-text"
                  style={{ animationDelay: `${revealDelay}s` }}
                >
                  {song.title}
                </span>
              )}
                {song.key && (
                  <span className="text-[9px] font-mono border border-stone-400 px-1 rounded opacity-50 uppercase">
                    {song.key}
                  </span>
                )}
              </div>
              <span
                className="text-xs ml-5 font-sans song-glow-text"
                style={{ animationDelay: `${revealDelay + 0.3}s` }}
              >
                {song.artist}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const App: React.FC = () => {
  const {
    isAuthenticated,
    loading,
    userTracks,
    matchedSongs,
    sonicData,
    login,
    enableDemoMode,
    timeRange,
    setTimeRange
  } = useSheetifyData();

  const [slabWidth, setSlabWidth] = useState(800);
  const [musicSeed, setMusicSeed] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [requestEmail, setRequestEmail] = useState('');
  const [requestStatus, setRequestStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const slabRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Enable demo mode via hash route
  useEffect(() => {
    if (window.location.hash === '#demo' && !isAuthenticated) {
      enableDemoMode();
    }
  }, []);

  // Map time range options to time signatures
  const timeSignatureMap: Record<string, string> = {
    'short_term': '4/4',
    'medium_term': '3/4',
    'long_term': '6/4'
  };

  const currentTimeSignature = timeSignatureMap[timeRange] || '4/4';

  const handleMatchTaste = () => {
    setMusicSeed(prev => prev + 1);
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestEmail) return;
    setRequestStatus('sending');
    try {
      const apiBase = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'
        ? 'http://localhost:3000'
        : 'https://timikeys.com';
      await fetch(`${apiBase}/api/sheetify/request-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: requestEmail }),
      });
      setRequestStatus('sent');
      setRequestEmail('');
    } catch {
      setRequestStatus('error');
    }
  };

  const handleShare = async () => {
    if (!cardRef.current) return;
    setSharing(true);
    try {
      const canvas = await html2canvas(cardRef.current, {
        backgroundColor: '#fdfbf7',
        scale: 2,
        useCORS: true,
      });
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], 'sheetify-receipt.png', { type: 'image/png' });

        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: 'My Sheetify Receipt',
            text: 'Check out my music taste receipt from Sheetify!',
            files: [file],
          });
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'sheetify-receipt.png';
          a.click();
          URL.revokeObjectURL(url);
        }
      }, 'image/png');
    } catch (e) {
      console.error('Share failed:', e);
    } finally {
      setSharing(false);
    }
  };

  // Convert real data to display format
  // We use `matchedSongs` because the user asked to render the "Receipt" using `matchedSongs`.
  // `matchedSongs` is { track, matchType, matches }.
  const displaySongs = matchedSongs.slice(0, 15).map((item) => ({
    title: item.track.name,
    artist: item.track.artists[0].name,
    key: item.matchType !== 'none' ? (item.matchType === 'exact' ? 'MATCH' : 'VIBE') : '',
    spotifyId: item.track.id,
  }));

  // Resize Observer
  useEffect(() => {
    if (!slabRef.current) return;
    const observer = new ResizeObserver((entries) => {
      window.requestAnimationFrame(() => {
        if (!Array.isArray(entries) || !entries.length) return;
        setSlabWidth(entries[0].contentRect.width);
      });
    });
    observer.observe(slabRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[#e8e4dc] text-stone-900 p-2 md:p-8 flex flex-col items-center font-serif">

      {/* Input / Header Area — rendered inside the paper card below */}
      <div className="w-full max-w-4xl mb-6" />

      <div className="w-full max-w-4xl relative shadow-2xl perspective-1000">

        {/* Paper Background */}
        <div ref={cardRef} className="rustic-paper relative overflow-hidden rounded-sm border border-[#c4b99a] min-h-[800px]">

          {/* New Header Section */}
          <div className="px-8 pt-4 pb-2 relative flex flex-col items-center z-30">

            {/* 1. Logo */}
            <div className="relative h-20 w-full flex flex-col items-center justify-center mb-2">
              <img
                src="/keyslogo.gif"
                alt="Logo"
                className="h-full w-auto object-contain mix-blend-multiply opacity-90"
              />
            </div>

            {/* Login + Request Access */}
            {!isAuthenticated && !loading && (
              <div className="flex flex-col items-center gap-6 mb-6 w-full max-w-md">
                <button
                  onClick={login}
                  className="flex items-center gap-2 font-serif text-stone-800 border border-stone-800 bg-[#f5f0e6] hover:bg-[#ebe5d8] py-3 px-8 transition-all active:translate-x-[1px] active:translate-y-[1px]"
                  style={{ boxShadow: '2px 2px 0 #44403c' }}
                >
                  <LogIn size={18} />
                  <span className="uppercase tracking-widest text-sm">Login with Spotify</span>
                </button>

                <div className="w-full border-t border-stone-300 pt-5 text-center">
                  <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-stone-500 mb-3">
                    Don't have access yet?
                  </p>
                  {requestStatus === 'sent' ? (
                    <p className="font-serif text-stone-600 text-sm italic">
                      Request received — we'll add you shortly.
                    </p>
                  ) : (
                    <form onSubmit={handleRequestAccess} className="flex gap-2 w-full">
                      <input
                        type="email"
                        required
                        placeholder="Your Spotify email"
                        value={requestEmail}
                        onChange={(e) => setRequestEmail(e.target.value)}
                        className="flex-1 px-4 py-2 border border-stone-400 bg-[#f5f0e6] font-serif text-sm text-stone-800 outline-none focus:border-stone-600 placeholder:text-stone-400"
                      />
                      <button
                        type="submit"
                        disabled={requestStatus === 'sending'}
                        className="font-serif text-stone-600 border border-stone-400 bg-[#f5f0e6] hover:bg-[#ebe5d8] py-2 px-5 transition-all active:translate-x-[1px] active:translate-y-[1px] text-sm uppercase tracking-widest"
                        style={{ boxShadow: '2px 2px 0 #a8a29e' }}
                      >
                        {requestStatus === 'sending' ? '...' : 'Request'}
                      </button>
                    </form>
                  )}
                  {requestStatus === 'error' && (
                    <p className="font-serif text-red-700 text-xs mt-2 italic">Something went wrong. Try again.</p>
                  )}
                </div>
              </div>
            )}

            {/* 2. Controls Row */}
            <div className="w-full flex items-end justify-between px-2 md:px-8 pb-4 relative z-20">

              {/* Left: Time Selection */}
              <div className="flex-1 flex justify-start">
                <div className="relative group bg-[#fdfbf7] border border-stone-800 px-3 py-1 shadow-[2px_2px_0_#44403c] active:shadow-none active:translate-x-[1px] active:translate-y-[1px] transition-all">
                  <select
                    value={timeRange}
                    onChange={(e) => setTimeRange(e.target.value)}
                    className="appearance-none bg-transparent font-serif text-sm uppercase tracking-widest cursor-pointer focus:outline-none pr-6 text-stone-800"
                  >
                    <option value="short_term">Last Month</option>
                    <option value="medium_term">3 Months</option>
                    <option value="long_term">6 Months</option>
                  </select>
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[10px]">▼</span>
                </div>
              </div>

              {/* Center: Match Your Taste (Shuffle) */}
              <div className="flex-none px-4">
                <button
                  onClick={handleMatchTaste}
                  className="flex flex-col items-center group"
                >
                  <div className="text-orange-500 transition-transform group-hover:scale-110 duration-300">
                    <CodaSymbol className="w-8 h-8" />
                  </div>
                  <span className="font-mono text-[10px] text-orange-600/80 tracking-[0.2em] mt-1 group-hover:text-orange-600 transition-colors uppercase border-b border-transparent group-hover:border-orange-400">
                    shuffle vibe
                  </span>
                </button>
              </div>

              {/* Right: Sonic Score Display */}
              <div className="flex-1 flex justify-end">
                {sonicData && (
                  <div className="font-mono text-xs text-right">
                    <div className="text-stone-500">SONIC RANGE</div>
                    <div className="text-2xl font-bold">{Math.round(sonicData.score)}%</div>
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Dotted separator line */}
          <div className="border-b border-dashed border-stone-300 mx-8 mb-6 opacity-50 relative z-20"></div>

          {/* Main Content Area */}
          <div ref={slabRef} className="px-2 md:px-8 pb-12 w-full relative">

            {/* 1. Animated VexFlow Staves (Intro) */}
            <div className="mb-4 w-full transition-all duration-500 relative z-20">
              <div className="w-full overflow-hidden">
                {/* Top Staff */}
                <VexStaff
                  width={slabWidth}
                  delay={0.2}
                  timeSignature={currentTimeSignature}
                  seed={musicSeed}
                  sonicScore={sonicData?.score || 50}
                />
              </div>
              <div className="w-full overflow-hidden -mt-8">
                {/* Bottom Staff */}
                <VexStaff
                  width={slabWidth}
                  delay={2.5}
                  timeSignature={currentTimeSignature}
                  clef="treble"
                  seed={musicSeed}
                  sonicScore={sonicData?.score || 50}
                />
              </div>
            </div>

            {/* 2. Song List */}
            <div className="flex flex-col gap-2 mt-2 relative">

              {/* 3D Card Overlay - hidden for now */}
              {/* <div className="absolute top-0 left-0 w-full flex justify-center z-10 pointer-events-none h-[400px]">
                <div className="pointer-events-auto">
                  <ThreeCard />
                </div>
              </div> */}

              {loading && (
                <div className="text-center py-20 font-script text-3xl opacity-50 animate-pulse relative z-0">
                  Fetching your history...
                </div>
              )}

              {!loading && (() => {
                const rows = [];
                for (let i = 0; i < displaySongs.length; i += 3) {
                  rows.push(
                    <StaffRow
                      key={i}
                      songs={displaySongs.slice(i, i + 3)}
                      startIndex={i}
                      rowIndex={i / 3}
                      slabWidth={slabWidth}
                      timeSignature={currentTimeSignature}
                      sonicScore={sonicData?.score || 50}
                      musicSeed={musicSeed}
                    />
                  );
                }
                return rows;
              })()}
            </div>

            {/* Footer */}
            <div className="mt-12 text-center border-t border-stone-900 pt-4 flex flex-col items-center gap-3 opacity-80 relative z-20">
              <div className="h-8 w-64 bg-[url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABAAgMAAADXB5lNAAAADFBMVEUAAAAAAAAAAAD///+i1c8vAAAAAXRSTlMAQObYZgAAAAlwSFlzAAAOxAAADsQBlSsOGwAAADxJREFUOMtjGMbAAIyCkYGhYCCCAgYGoQIMDIIFDBwKCxgoFA4wcCg8YOBQeMDAofCAgUPhAQOHwoHBAwYA/gMMCF316W0AAAAASUVORK5CYII=')] bg-repeat-x opacity-60"></div>
              <p className="font-mono text-[10px] tracking-[0.3em] uppercase">Generated by Sheetify</p>
              {isAuthenticated && displaySongs.length > 0 && (
                <button
                  onClick={handleShare}
                  disabled={sharing}
                  className="flex items-center gap-2 font-serif text-stone-600 border border-stone-400 bg-[#fdfbf7] hover:bg-stone-100 py-2 px-6 transition-all active:translate-x-[1px] active:translate-y-[1px] mb-2"
                  style={{ boxShadow: '2px 2px 0 #a8a29e' }}
                >
                  {sharing ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
                  <span className="uppercase tracking-widest text-xs">
                    {sharing ? 'Generating...' : 'Share Receipt'}
                  </span>
                </button>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
