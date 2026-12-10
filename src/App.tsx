import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Search, Star, Tv, X } from 'lucide-react';
import {
  APP_LOGO_URL,
  CHANNELS,
  FEATURED_CHANNELS,
  LA7_AND_OTHER_CHANNELS,
  MEDIASET_CHANNELS,
  RAI_CHANNELS,
} from './data/channels';
import { generateDailyFallbackEpg } from './data/epgSchedules';
import { FeaturedChannelCard, StandardChannelCard } from './components/ChannelCard';
import { ChannelScheduleDrawer, FullEpgView } from './components/EpgPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShakaVideoPlayer } from './components/ShakaVideoPlayer';
import type { Channel, EpgProgram, StreamSource } from './types/tv';
import { buildApiUrl, hasBackendProxy } from './utils/apiConfig';
import { dedupeEpgPrograms, formatItalianTime, getCurrentAndNextProgram } from './utils/epgUtils';

type MainView = 'diretta' | 'preferiti' | 'palinsesto' | 'canali';

const FAVORITES_STORAGE_KEY = 'zio_enzuccio_tv_favorites_v1';

function loadStoredFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return ['rsi-la-1', 'rsi-la-2', 'tv8', 'canale-5'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return ['rsi-la-1', 'rsi-la-2', 'tv8', 'canale-5'];
  }
}

function buildInitialEpgMap(): Record<string, EpgProgram[]> {
  const now = new Date();
  const initial: Record<string, EpgProgram[]> = {};
  for (const ch of CHANNELS) {
    initial[ch.id] = generateDailyFallbackEpg(ch.id, ch.name, ch.network, now);
  }
  return initial;
}

export default function App() {
  const [activeView, setActiveView] = useState<MainView>('diretta');
  const [activeChannel, setActiveChannel] = useState<Channel>(CHANNELS[0]); // Default: RSI LA 1
  const [favorites, setFavorites] = useState<string[]>(loadStoredFavorites);
  const [epgByChannel, setEpgByChannel] = useState<Record<string, EpgProgram[]>>(buildInitialEpgMap);
  const [resolvedStreamsByChannel, setResolvedStreamsByChannel] = useState<
    Record<string, StreamSource[]>
  >({});
  const [scheduleChannel, setScheduleChannel] = useState<Channel | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const playerTopRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Periodic clock tick for EPG live progress bars
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Fetch live EPG snapshot from backend (gracefully uses local Italian schedule on static GitHub Pages)
  useEffect(() => {
    if (!hasBackendProxy()) return;
    let cancelled = false;
    async function loadEpg() {
      try {
        const res = await fetch(buildApiUrl('/api/epg'), { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          channels?: Record<string, { programs?: EpgProgram[] }>;
        };
        if (!cancelled && data.channels) {
          setEpgByChannel((prev) => {
            const next = { ...prev };
            for (const [id, info] of Object.entries(data.channels!)) {
              if (info?.programs && info.programs.length > 0) {
                const cleaned = dedupeEpgPrograms(info.programs, id);
                if (cleaned.length > 0) {
                  next[id] = cleaned;
                }
              }
            }
            return next;
          });
        }
      } catch {
        // Keep local daily Italian schedules
      }
    }
    void loadEpg();
    return () => {
      cancelled = true;
    };
  }, []);

  // Preload pre-warmed healthy stream map so switching between RSI and any other channel starts at 0ms
  useEffect(() => {
    if (!hasBackendProxy()) return;
    let cancelled = false;
    let followupTimer: number | null = null;

    async function loadPreResolvedStreams() {
      try {
        const res = await fetch(buildApiUrl('/api/resolve-all'));
        if (!res.ok) return;
        const data = (await res.json()) as {
          channels?: Record<string, StreamSource[]>;
          warmedCount?: number;
          totalChannels?: number;
        };
        if (!cancelled && data.channels) {
          setResolvedStreamsByChannel((prev) => ({ ...prev, ...data.channels }));
          if ((data.warmedCount ?? 0) < (data.totalChannels ?? CHANNELS.length)) {
            followupTimer = window.setTimeout(() => {
              void loadPreResolvedStreams();
            }, 3500);
          }
        }
      } catch {
        // Fallback per-channel resolution handles uncached channels automatically
      }
    }

    void loadPreResolvedStreams();
    return () => {
      cancelled = true;
      if (followupTimer) window.clearTimeout(followupTimer);
    };
  }, []);

  // Persist favorites
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // ignore storage quota
    }
  }, [favorites]);

  const handleToggleFavorite = useCallback((channelId: string) => {
    setFavorites((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
    );
  }, []);

  const handleSelectChannel = useCallback((channel: Channel) => {
    setActiveChannel(channel);
    setActiveView('diretta');
    window.requestAnimationFrame(() => {
      playerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const handleZapChannel = useCallback(
    (delta: number) => {
      const idx = CHANNELS.findIndex((c) => c.id === activeChannel.id);
      const nextIdx = (idx + delta + CHANNELS.length) % CHANNELS.length;
      setActiveChannel(CHANNELS[nextIdx]);
    },
    [activeChannel.id]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = useCallback(
    (ch: Channel) => {
      if (!normalizedQuery) return true;
      return (
        ch.name.toLowerCase().includes(normalizedQuery) ||
        ch.network.toLowerCase().includes(normalizedQuery) ||
        ch.lcn.toLowerCase().includes(normalizedQuery) ||
        ch.groupLabel.toLowerCase().includes(normalizedQuery)
      );
    },
    [normalizedQuery]
  );

  const filteredFeatured = useMemo(
    () => FEATURED_CHANNELS.filter(matchesSearch),
    [matchesSearch]
  );
  const filteredRai = useMemo(() => RAI_CHANNELS.filter(matchesSearch), [matchesSearch]);
  const filteredMediaset = useMemo(
    () => MEDIASET_CHANNELS.filter(matchesSearch),
    [matchesSearch]
  );
  const filteredLa7Others = useMemo(
    () => LA7_AND_OTHER_CHANNELS.filter(matchesSearch),
    [matchesSearch]
  );

  const favoriteChannels = useMemo(
    () => CHANNELS.filter((ch) => favorites.includes(ch.id)),
    [favorites]
  );

  const activeChannelPrograms = epgByChannel[activeChannel.id] ?? [];
  const activeEpgStatus = useMemo(
    () => getCurrentAndNextProgram(activeChannelPrograms, nowMs),
    [activeChannelPrograms, nowMs]
  );

  return (
    <div className="safe-app-shell min-h-screen w-full max-w-full overflow-x-clip bg-[#161A20] text-[#BAE6FD] flex flex-col">
      {/* Top Bar Contract: Clean 3-Zone Dark Gray Header with Android/iOS status-bar safe area */}
      <header className="safe-top-header sticky top-0 z-40 w-full bg-[#1C212A]/95 backdrop-blur-md border-b border-[#2C3442]">
        <div className="max-w-7xl mx-auto h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Logo & Single-Line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('diretta')}
            className="tv-focusable flex items-center gap-2 sm:gap-3 rounded-xl focus-visible:outline-none min-w-0 shrink"
          >
            <img
              src={APP_LOGO_URL}
              alt="Logo Zio Enzuccio TV"
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover ring-2 ring-sky-400/80 shadow-sm shrink-0"
            />
            <span className="font-display text-base sm:text-xl font-extrabold tracking-tight text-blue-400 truncate">
              Zio Enzuccio TV
            </span>
          </button>

          {/* Zone 2: 4 Single-Line Navigation Links */}
          <nav
            aria-label="Navigazione principale"
            className="hidden md:flex items-center gap-6 text-sm font-semibold shrink-0"
          >
            {(
              [
                { id: 'diretta', label: 'Diretta' },
                { id: 'preferiti', label: `Preferiti (${favorites.length})` },
                { id: 'palinsesto', label: 'Palinsesto' },
                { id: 'canali', label: 'Tutti i Canali' },
              ] as const
            ).map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`tv-focusable py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-sky-400 text-blue-400'
                      : 'border-transparent text-sky-300/80 hover:text-sky-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install App (PWA) + Guida TV */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setActiveView('palinsesto')}
              className="tv-focusable min-h-[40px] px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sky-50 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-4 h-4 text-sky-200 shrink-0" />
              <span className="sm:hidden">Guida</span>
              <span className="hidden sm:inline">Guida TV</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-7 space-y-6 sm:space-y-8 overflow-x-clip">
        {/* VIEW: DIRETTA (Hero Shaka Player + 4 Featured in Rilievo + Rai + Mediaset + LA7 & Altri) */}
        {activeView === 'diretta' && (
          <>
            {/* Player Stage + Active Channel Schedule Card */}
            <div ref={playerTopRef} className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              <div className="xl:col-span-8 min-w-0">
                <ShakaVideoPlayer
                  channel={activeChannel}
                  allChannels={CHANNELS}
                  preResolvedSources={resolvedStreamsByChannel[activeChannel.id]}
                  epgPrograms={activeChannelPrograms}
                  isFavorite={favorites.includes(activeChannel.id)}
                  onSelectChannel={handleSelectChannel}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenSchedule={(ch) => setScheduleChannel(ch)}
                  onPrevChannel={() => handleZapChannel(-1)}
                  onNextChannel={() => handleZapChannel(1)}
                />
              </div>

              {/* Active Channel Quick Schedule Side Card */}
              <aside
                aria-label={`Palinsesto rapido di ${activeChannel.name}`}
                className="xl:col-span-4 min-w-0 bg-[#1F2530] rounded-2xl border border-[#2E3746] flex flex-col overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-[#2E3746] bg-[#1A202A] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-blue-400 truncate">
                      Palinsesto · {activeChannel.name}
                    </h2>
                    <p className="text-xs text-sky-300/75">Programmazione di oggi</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScheduleChannel(activeChannel)}
                    className="tv-focusable text-xs font-semibold text-sky-400 hover:text-sky-200 whitespace-nowrap shrink-0"
                  >
                    Vedi tutto
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto max-h-[380px] xl:max-h-[430px] divide-y divide-[#2B3444] px-5 py-2">
                  {activeChannelPrograms.map((prog, idx) => {
                    const isLive = activeEpgStatus.current?.id === prog.id;
                    return (
                      <div key={`${prog.id}-${idx}`} className="py-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              isLive ? 'text-sky-400' : 'text-sky-300/70'
                            }`}
                          >
                            {formatItalianTime(prog.startTime)} – {formatItalianTime(prog.endTime)}
                          </span>
                          <span className="text-[11px] text-sky-300/75">
                            {isLive ? 'In onda ora' : prog.category}
                          </span>
                        </div>
                        <p
                          className={`mt-1 text-sm font-semibold leading-snug ${
                            isLive ? 'text-blue-300' : 'text-sky-100'
                          }`}
                        >
                          {prog.title}
                        </p>
                        {isLive && (
                          <div className="mt-2 h-1.5 rounded-full bg-[#161A20] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400"
                              style={{ width: `${activeEpgStatus.progressPercent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>
            </div>

            {/* SEZIONE 1: 4 CANALI IN PRIMO PIANO (IN RILIEVO) */}
            <section
              aria-label="Canali in Primo Piano"
              className="rounded-2xl sm:rounded-3xl bg-gradient-to-b from-[#1E2633] to-[#1A202B] border border-sky-400/25 p-3.5 sm:p-6 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-blue-400 tracking-tight">
                    In Primo Piano
                  </h2>
                  <p className="text-sm text-sky-300/85 mt-0.5">
                    RSI LA 1, RSI LA 2 in italiano, TV8 e Canale 5 in rilievo
                  </p>
                </div>
                <span className="text-xs font-medium text-sky-300/75">
                  4 canali principali · Riproduzione automatica
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {FEATURED_CHANNELS.map((ch) => (
                  <FeaturedChannelCard
                    key={ch.id}
                    channel={ch}
                    programs={epgByChannel[ch.id] ?? []}
                    isActive={activeChannel.id === ch.id}
                    isFavorite={favorites.includes(ch.id)}
                    nowMs={nowMs}
                    onSelect={handleSelectChannel}
                    onToggleFavorite={handleToggleFavorite}
                    onOpenSchedule={setScheduleChannel}
                  />
                ))}
              </div>
            </section>

            {/* Barra di ricerca rapida per tutti i canali sottostanti */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-sky-400/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca canale Rai, Mediaset, LA7 o numero..."
                  aria-label="Cerca canale"
                  className="w-full min-h-[44px] pl-10 pr-9 py-2 rounded-xl bg-[#1F2530] border border-[#2E3746] focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 outline-none text-sm text-sky-100 placeholder:text-sky-300/45"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Cancella ricerca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-sky-300/60 hover:text-sky-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <p className="text-xs text-sky-300/80 font-medium">
                {CHANNELS.length} canali disponibili · Lingua Italiana
              </p>
            </div>

            {/* SEZIONE 2: CANALI RAI (APPENA SOTTO I 4 IN RILIEVO) */}
            {filteredRai.length > 0 && (
              <section aria-label="Canali Rai" className="space-y-4">
                <div className="flex items-baseline justify-between gap-4 border-b border-[#2E3746] pb-2.5">
                  <h2 className="text-lg sm:text-xl font-bold text-blue-400">Canali Rai</h2>
                  <span className="text-xs text-sky-300/80 font-mono tabular-nums">
                    {filteredRai.length} canali
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredRai.map((ch) => (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* SEZIONE 3: CANALI MEDIASET */}
            {filteredMediaset.length > 0 && (
              <section aria-label="Canali Mediaset" className="space-y-4">
                <div className="flex items-baseline justify-between gap-4 border-b border-[#2E3746] pb-2.5">
                  <h2 className="text-lg sm:text-xl font-bold text-blue-400">Canali Mediaset</h2>
                  <span className="text-xs text-sky-300/80 font-mono tabular-nums">
                    {filteredMediaset.length} canali
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredMediaset.map((ch) => (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* SEZIONE 4: LA7 E TUTTI GLI ALTRI CANALI */}
            {filteredLa7Others.length > 0 && (
              <section aria-label="LA7 e altri canali" className="space-y-4">
                <div className="flex items-baseline justify-between gap-4 border-b border-[#2E3746] pb-2.5">
                  <h2 className="text-lg sm:text-xl font-bold text-blue-400">
                    LA7 e Tutti gli Altri Canali
                  </h2>
                  <span className="text-xs text-sky-300/80 font-mono tabular-nums">
                    {filteredLa7Others.length} canali
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredLa7Others.map((ch) => (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </section>
            )}

            {normalizedQuery &&
              filteredRai.length === 0 &&
              filteredMediaset.length === 0 &&
              filteredLa7Others.length === 0 &&
              filteredFeatured.length === 0 && (
                <div className="bg-[#1F2530] rounded-2xl border border-[#2E3746] p-10 text-center">
                  <p className="text-base font-semibold text-blue-300">
                    Nessun canale trovato per “{searchQuery}”
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-3 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sky-50 text-xs font-semibold"
                  >
                    Mostra tutti i canali
                  </button>
                </div>
              )}
          </>
        )}

        {/* VIEW: PREFERITI */}
        {activeView === 'preferiti' && (
          <section aria-label="Canali Preferiti" className="space-y-6">
            <div className="bg-[#1F2530] rounded-2xl border border-[#2E3746] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-blue-400">I Tuoi Canali Preferiti</h2>
                <p className="text-sm text-sky-300/80 mt-0.5">
                  Accesso rapido ai tuoi canali salvati su questo dispositivo
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-sky-400 tabular-nums">
                {favoriteChannels.length} salvati
              </span>
            </div>

            {favoriteChannels.length === 0 ? (
              <div className="bg-[#1F2530] rounded-2xl border border-[#2E3746] p-10 text-center max-w-xl mx-auto">
                <Star className="w-10 h-10 text-sky-400 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-blue-400">
                  Nessun canale nei preferiti
                </h3>
                <p className="text-sm text-sky-300/80 mt-1.5">
                  Tocca la stella su qualsiasi canale per aggiungerlo qui e ritrovarlo subito.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFavorites(['rsi-la-1', 'rsi-la-2', 'tv8', 'canale-5'])}
                    className="tv-focusable min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sky-50 text-xs font-semibold"
                  >
                    Aggiungi RSI LA 1, LA 2, TV8 e Canale 5
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('diretta')}
                    className="tv-focusable min-h-[44px] px-4 py-2 rounded-xl border border-[#344054] text-sky-200 hover:bg-[#2A3342] text-xs font-semibold"
                  >
                    Esplora tutti i canali
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {favoriteChannels.map((ch) =>
                  ch.category === 'featured' ? (
                    <FeaturedChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ) : (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  )
                )}
              </div>
            )}
          </section>
        )}

        {/* VIEW: PALINSESTO COMPLETO */}
        {activeView === 'palinsesto' && (
          <FullEpgView
            channels={CHANNELS}
            epgByChannel={epgByChannel}
            favorites={favorites}
            nowMs={nowMs}
            onWatchChannel={handleSelectChannel}
            onOpenSchedule={setScheduleChannel}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {/* VIEW: TUTTI I CANALI (Elenco completo con ricerca) */}
        {activeView === 'canali' && (
          <section aria-label="Elenco completo canali" className="space-y-6">
            <div className="bg-[#1F2530] rounded-2xl border border-[#2E3746] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-blue-400">Tutti i Canali</h2>
                <p className="text-sm text-sky-300/80 mt-0.5">
                  Svizzera Italiana (RSI), Rai, Mediaset, LA7 e canali nazionali in chiaro
                </p>
              </div>
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 text-sky-400/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtra per nome o numero..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#161A20] border border-[#2E3746] focus:border-sky-400 outline-none text-sm text-sky-100 placeholder:text-sky-300/45"
                />
              </div>
            </div>

            {filteredFeatured.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-blue-400">In Primo Piano</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {filteredFeatured.map((ch) => (
                    <FeaturedChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </div>
            )}

            {filteredRai.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-blue-400">Canali Rai</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredRai.map((ch) => (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </div>
            )}

            {filteredMediaset.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-blue-400">Canali Mediaset</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredMediaset.map((ch) => (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </div>
            )}

            {filteredLa7Others.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-blue-400">LA7 e Altri Canali</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredLa7Others.map((ch) => (
                    <StandardChannelCard
                      key={ch.id}
                      channel={ch}
                      programs={epgByChannel[ch.id] ?? []}
                      isActive={activeChannel.id === ch.id}
                      isFavorite={favorites.includes(ch.id)}
                      nowMs={nowMs}
                      onSelect={handleSelectChannel}
                      onToggleFavorite={handleToggleFavorite}
                      onOpenSchedule={setScheduleChannel}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Quiet Dark Gray Footer */}
      <footer className="mt-10 border-t border-[#2C3442] bg-[#1A202A] w-full overflow-hidden">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-xs text-sky-300/75 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <img
              src={APP_LOGO_URL}
              alt="Zio Enzuccio TV"
              className="w-7 h-7 rounded-full object-cover ring-1 ring-sky-400/50 shrink-0"
            />
            <span className="font-semibold text-blue-400">Zio Enzuccio TV</span>
            <span aria-hidden="true">·</span>
            <span>Diretta TV in Italiano con Shaka Player</span>
          </div>
          <p className="max-w-full">
            Gestione automatica flussi DASH/HLS e Full Screen orizzontale Mobile &amp; TV
          </p>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (sits cleanly above Android/iOS system navigation buttons) */}
      <nav
        aria-label="Navigazione mobile"
        className="safe-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1C212A]/95 backdrop-blur-md border-t border-[#2C3442]"
      >
        <div className="h-14 grid grid-cols-4 items-center">
          {(
            [
              { id: 'diretta', label: 'Diretta', icon: Tv },
              { id: 'preferiti', label: 'Preferiti', icon: Star },
              { id: 'palinsesto', label: 'Palinsesto', icon: Calendar },
              { id: 'canali', label: 'Canali', icon: Search },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`flex flex-col items-center justify-center h-full transition-colors ${
                  active ? 'text-blue-400' : 'text-sky-300/70'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className="text-[10px] font-semibold mt-0.5 leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Per-Channel Schedule Drawer */}
      <ChannelScheduleDrawer
        channel={scheduleChannel}
        programs={scheduleChannel ? epgByChannel[scheduleChannel.id] ?? [] : []}
        isFavorite={scheduleChannel ? favorites.includes(scheduleChannel.id) : false}
        onClose={() => setScheduleChannel(null)}
        onWatchChannel={handleSelectChannel}
        onToggleFavorite={handleToggleFavorite}
      />
    </div>
  );
}
