import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import shaka from 'shaka-player';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ListVideo,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { APP_LOGO_URL } from '../data/channels';
import type {
  Channel,
  ChannelCategory,
  EpgProgram,
  ResolvedStreamResponse,
  StreamSource,
} from '../types/tv';
import { buildApiUrl, hasBackendProxy } from '../utils/apiConfig';
import { formatItalianTime, getCurrentAndNextProgram } from '../utils/epgUtils';

interface ShakaVideoPlayerProps {
  channel: Channel;
  allChannels: Channel[];
  preResolvedSources?: StreamSource[];
  epgPrograms: EpgProgram[];
  isFavorite: boolean;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
  onOpenSchedule: (channel: Channel) => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
}

interface QualityOption {
  id: number;
  label: string;
  height: number;
  bandwidth: number;
}

interface WebkitFullscreenElement extends HTMLDivElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}

const OFFICIAL_WEB_URLS: Record<string, string> = {
  'rsi-la-1': 'https://www.rsi.ch/play/tv/live',
  'rsi-la-2': 'https://www.rsi.ch/play/tv/live',
  tv8: 'https://tv8.it/streaming.html',
  'canale-5': 'https://mediasetinfinity.mediaset.it/diretta/canale5_cC5',
  'rai-1': 'https://www.raiplay.it/dirette/rai1',
  'rai-2': 'https://www.raiplay.it/dirette/rai2',
  'rai-3': 'https://www.raiplay.it/dirette/rai3',
  'rai-4': 'https://www.raiplay.it/dirette/rai4',
  'rai-5': 'https://www.raiplay.it/dirette/rai5',
  'rai-movie': 'https://www.raiplay.it/dirette/raimovie',
  'rai-premium': 'https://www.raiplay.it/dirette/raipremium',
  'rai-news-24': 'https://www.raiplay.it/dirette/rainews24',
  'rai-storia': 'https://www.raiplay.it/dirette/raistoria',
  'rai-scuola': 'https://www.raiplay.it/dirette/raiscuola',
  'rai-yoyo': 'https://www.raiplay.it/dirette/raiyoyo',
  'rai-gulp': 'https://www.raiplay.it/dirette/raigulp',
  'rai-sport': 'https://www.raiplay.it/dirette/raisport',
  la7: 'https://www.la7.it/dirette-tv',
};

const QUICK_SWITCH_GROUPS: Array<{ id: 'all' | ChannelCategory; label: string }> = [
  { id: 'all', label: 'Tutti' },
  { id: 'featured', label: 'RSI · Rilievo' },
  { id: 'rai', label: 'Rai' },
  { id: 'mediaset', label: 'Mediaset' },
  { id: 'la7-altri', label: 'LA7 & Altri' },
];

function getOfficialPortalUrl(channel: Channel): string {
  if (OFFICIAL_WEB_URLS[channel.id]) return OFFICIAL_WEB_URLS[channel.id];
  if (channel.category === 'rai') return 'https://www.raiplay.it/dirette';
  if (channel.category === 'mediaset') return 'https://mediasetinfinity.mediaset.it/dirette-tv';
  return 'https://www.rsi.ch/play/tv/live';
}

function getRaiPlayEmbedUrl(channel: Channel): string | null {
  if (channel.category !== 'rai') return null;
  const url = OFFICIAL_WEB_URLS[channel.id];
  return url && url.startsWith('https://www.raiplay.it/dirette/') ? url : null;
}

function measureViewport() {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, isPortrait: false };
  }
  const vv = window.visualViewport;
  const width = Math.round(vv?.width || window.innerWidth || document.documentElement.clientWidth);
  const height = Math.round(
    vv?.height || window.innerHeight || document.documentElement.clientHeight
  );
  const mediaPortrait =
    typeof window.matchMedia === 'function' && window.matchMedia('(orientation: portrait)').matches;
  return {
    width,
    height,
    isPortrait: height > width || mediaPortrait,
  };
}

function supportsNativeHlsPlayback(): boolean {
  if (typeof document === 'undefined') return false;
  const testVideo = document.createElement('video');
  return Boolean(
    testVideo.canPlayType('application/vnd.apple.mpegurl') ||
      testVideo.canPlayType('audio/mpegurl')
  );
}

export const ShakaVideoPlayer: React.FC<ShakaVideoPlayerProps> = ({
  channel,
  allChannels,
  preResolvedSources,
  epgPrograms,
  isFavorite,
  onSelectChannel,
  onToggleFavorite,
  onOpenSchedule,
  onPrevChannel,
  onNextChannel,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<shaka.Player | null>(null);
  const errorHandlerRef = useRef<((event: Event) => void) | null>(null);
  const loadSeqRef = useRef(0);
  const hideControlsTimerRef = useRef<number | null>(null);
  const localResolvedCacheRef = useRef<Map<string, StreamSource[]>>(new Map());

  const [sources, setSources] = useState<StreamSource[]>(
    () => preResolvedSources ?? channel.streams
  );
  const [resolvedChannelId, setResolvedChannelId] = useState<string | null>(() =>
    preResolvedSources ? channel.id : null
  );
  const [activeSourceIndex, setActiveSourceIndex] = useState(0);
  const [forceProxyFallback, setForceProxyFallback] = useState(false);
  const [useNativeDirectHls, setUseNativeDirectHls] = useState(false);
  const [useOfficialEmbed, setUseOfficialEmbed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [status, setStatus] = useState<'resolving' | 'loading' | 'playing' | 'error'>('loading');
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [autoMutedNotice, setAutoMutedNotice] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const volumeRef = useRef(0.9);
  const isMutedRef = useRef(false);
  const activeChannelIdRef = useRef<string | null>(null);
  const activeResolvedKeyRef = useRef<string>('');

  useEffect(() => {
    volumeRef.current = volume;
    isMutedRef.current = isMuted;
  }, [volume, isMuted]);

  // Fullscreen & horizontal landscape orientation state
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFixedFallbackFs, setIsFixedFallbackFs] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState(measureViewport);

  // Accessible overlays
  const [showControls, setShowControls] = useState(true);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showChannelSwitcher, setShowChannelSwitcher] = useState(false);
  const [switcherGroup, setSwitcherGroup] = useState<'all' | ChannelCategory>('all');
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [selectedQualityId, setSelectedQualityId] = useState<number | 'auto'>('auto');
  const [audioLanguages, setAudioLanguages] = useState<string[]>([]);
  const [selectedAudioLang, setSelectedAudioLang] = useState<string>('it');

  const [nowTick, setNowTick] = useState(() => Date.now());

  // Sync live viewport dimensions & portrait detection across resize, orientationchange, visualViewport, and screen.orientation
  useEffect(() => {
    const updateOrientation = () => {
      setViewportMetrics(measureViewport());
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    window.visualViewport?.addEventListener('resize', updateOrientation);
    screen.orientation?.addEventListener?.('change', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      window.visualViewport?.removeEventListener('resize', updateOrientation);
      screen.orientation?.removeEventListener?.('change', updateOrientation);
    };
  }, []);

  // Lock page scroll while fixed fullscreen fallback is active
  useEffect(() => {
    if (isFixedFallbackFs) {
      document.body.classList.add('zio-fs-lock');
    } else {
      document.body.classList.remove('zio-fs-lock');
    }
    return () => {
      document.body.classList.remove('zio-fs-lock');
    };
  }, [isFixedFallbackFs]);

  useEffect(() => {
    const interval = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  // Announce channel changes for screen readers & TV accessibility
  useEffect(() => {
    setLiveAnnouncement(`Canale selezionato: ${channel.name}, ${channel.network}`);
  }, [channel.id, channel.name, channel.network]);

  // Destroy persistent Shaka Player instance ONLY on component unmount (never between channel zaps!)
  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
      if (playerRef.current) {
        void playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, []);

  const { current: currentProgram, next: nextProgram, progressPercent } = useMemo(
    () => getCurrentAndNextProgram(epgPrograms, nowTick),
    [epgPrograms, nowTick]
  );

  const activeSource = sources[activeSourceIndex] ?? channel.streams[0];

  const switcherChannels = useMemo(() => {
    if (switcherGroup === 'all') return allChannels;
    return allChannels.filter((c) => c.category === switcherGroup);
  }, [allChannels, switcherGroup]);

  const bumpControlsVisibility = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      setShowControls(false);
      setShowSettingsMenu(false);
    }, 4000);
  }, []);

  const officialEmbedUrl = useMemo(() => getRaiPlayEmbedUrl(channel), [channel]);
  const preResolvedSourcesRef = useRef<StreamSource[] | undefined>(preResolvedSources);
  preResolvedSourcesRef.current = preResolvedSources;
  const preResolvedKey = useMemo(
    () => (preResolvedSources && preResolvedSources.length > 0 ? preResolvedSources.map((s) => s.url).join('|') : ''),
    [preResolvedSources]
  );

  // Instant 0ms source resolution from pre-warmed cache, with background fallback if uncached
  useEffect(() => {
    const incomingPreResolved = preResolvedSourcesRef.current;
    const isSameChannel = activeChannelIdRef.current === channel.id;
    // Ignore redundant /api/resolve-all polling ticks that return identical URLs for the active channel
    if (isSameChannel && (!preResolvedKey || preResolvedKey === activeResolvedKeyRef.current)) {
      return;
    }

    let cancelled = false;
    activeChannelIdRef.current = channel.id;
    setErrorDetail('');
    setActiveSourceIndex(0);
    setForceProxyFallback(false);
    setUseNativeDirectHls(false);
    setUseOfficialEmbed(false);
    setQualities([]);
    setSelectedQualityId('auto');
    setAudioLanguages([]);
    setShowSettingsMenu(false);

    const activateResolvedSources = (resolvedList: StreamSource[]) => {
      const onlyGeoBlockedRaiRelinker =
        Boolean(officialEmbedUrl) &&
        resolvedList.length > 0 &&
        resolvedList.every((s) => /mediapolis(?:event)?\.rai\.it/i.test(s.url));

      activeResolvedKeyRef.current = resolvedList.map((s) => s.url).join('|');
      setSources(resolvedList);
      setResolvedChannelId(channel.id);

      if (onlyGeoBlockedRaiRelinker) {
        // Cancel any in-flight Shaka load immediately so it cannot race with native HLS or RaiPlay embed
        loadSeqRef.current += 1;
        // On Safari / iOS / Smart TVs with native HLS, play Rai Relinker directly from the user's Italian IP
        // inside our clean full-bleed <video> player without any RaiPlay iframe chrome!
        if (supportsNativeHlsPlayback()) {
          setUseNativeDirectHls(true);
          setUseOfficialEmbed(false);
          setStatus('loading');
        } else {
          if (playerRef.current) {
            void playerRef.current.detach().catch(() => {});
          }
          setUseNativeDirectHls(false);
          setUseOfficialEmbed(true);
          setStatus('playing');
        }
      } else {
        setUseNativeDirectHls(false);
        setUseOfficialEmbed(false);
        setStatus('loading');
      }
    };

    const instantSources =
      (incomingPreResolved && incomingPreResolved.length > 0 ? incomingPreResolved : null) ??
      localResolvedCacheRef.current.get(channel.id) ??
      null;

    if (instantSources) {
      activateResolvedSources(instantSources);
      return;
    }

    if (!hasBackendProxy()) {
      activateResolvedSources(channel.streams);
      return;
    }

    setResolvedChannelId(null);
    setStatus('resolving');

    async function resolveStreams() {
      try {
        const res = await fetch(buildApiUrl(`/api/resolve/${encodeURIComponent(channel.id)}`));
        if (!res.ok) throw new Error('Risoluzione sorgenti non riuscita');
        const data = (await res.json()) as ResolvedStreamResponse;
        const resolvedList = data.sources.length > 0 ? data.sources : channel.streams;
        localResolvedCacheRef.current.set(channel.id, resolvedList);
        if (!cancelled) {
          activateResolvedSources(resolvedList);
        }
      } catch {
        if (!cancelled) {
          activateResolvedSources(channel.streams);
        }
      }
    }

    void resolveStreams();
    return () => {
      cancelled = true;
    };
  }, [channel, preResolvedKey, officialEmbedUrl]);

  // Native direct HLS playback (Safari / iOS / Smart TVs) directly from the user's Italian IP
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !useNativeDirectHls || !activeSource || resolvedChannelId !== channel.id) {
      return;
    }

    let cancelled = false;
    let started = false;
    let failTimer: number | null = null;
    const mySeq = ++loadSeqRef.current;
    setStatus('loading');

    const clearFailTimer = () => {
      if (failTimer !== null) {
        window.clearTimeout(failTimer);
        failTimer = null;
      }
    };

    const handleReadyToPlay = () => {
      if (cancelled || started || loadSeqRef.current !== mySeq) return;
      started = true;
      clearFailTimer();
      videoEl.volume = volumeRef.current;
      videoEl.muted = isMutedRef.current;
      void videoEl
        .play()
        .then(() => {
          if (!cancelled && loadSeqRef.current === mySeq) {
            setIsPlaying(true);
            setAutoMutedNotice(false);
            setStatus('playing');
          }
        })
        .catch(() => {
          if (cancelled || loadSeqRef.current !== mySeq) return;
          videoEl.muted = true;
          setIsMuted(true);
          setAutoMutedNotice(true);
          void videoEl.play().catch(() => {});
          setIsPlaying(!videoEl.paused);
          setStatus('playing');
        });
    };

    const handleNativeError = () => {
      if (cancelled || loadSeqRef.current !== mySeq) return;
      clearFailTimer();
      videoEl.removeEventListener('loadedmetadata', handleReadyToPlay);
      videoEl.removeEventListener('canplay', handleReadyToPlay);
      videoEl.removeEventListener('error', handleNativeError);
      videoEl.removeAttribute('src');
      videoEl.load();

      // Try the next relinker variant (e.g. output=7 -> appleTV -> rainet -> output=16) before falling back to RaiPlay embed
      if (activeSourceIndex + 1 < sources.length) {
        setActiveSourceIndex((prev) => prev + 1);
        return;
      }

      setUseNativeDirectHls(false);
      if (officialEmbedUrl) {
        setUseOfficialEmbed(true);
        setStatus('playing');
      } else {
        setStatus('error');
        setErrorDetail('Il flusso di questo canale è momentaneamente non disponibile.');
      }
    };

    async function startNativeHls() {
      // Cleanly detach Shaka Player BEFORE mutating videoEl.src so MediaSource never races with native HLS
      if (playerRef.current) {
        try {
          await playerRef.current.detach();
        } catch {
          try {
            await playerRef.current.destroy();
          } catch {
            // ignore
          }
          playerRef.current = null;
        }
      }

      if (cancelled || loadSeqRef.current !== mySeq || !videoRef.current) return;

      const el = videoRef.current;
      el.addEventListener('loadedmetadata', handleReadyToPlay);
      el.addEventListener('canplay', handleReadyToPlay);
      el.addEventListener('error', handleNativeError);

      failTimer = window.setTimeout(() => {
        if (!started && !cancelled && loadSeqRef.current === mySeq) {
          handleNativeError();
        }
      }, 9000);

      el.src = activeSource.url;
      el.load();
    }

    void startNativeHls();

    return () => {
      cancelled = true;
      clearFailTimer();
      videoEl.removeEventListener('loadedmetadata', handleReadyToPlay);
      videoEl.removeEventListener('canplay', handleReadyToPlay);
      videoEl.removeEventListener('error', handleNativeError);
      if (videoEl.getAttribute('src') === activeSource.url) {
        videoEl.removeAttribute('src');
        videoEl.load();
      }
    };
  }, [
    useNativeDirectHls,
    activeSource,
    activeSourceIndex,
    sources.length,
    resolvedChannelId,
    channel.id,
    officialEmbedUrl,
    reloadNonce,
  ]);

  // Persistent zero-latency Shaka Player loader (reuses attached player across RSI <-> normal channel zaps!)
  useEffect(() => {
    const videoEl = videoRef.current;
    if (
      !videoEl ||
      !activeSource ||
      resolvedChannelId !== channel.id ||
      useOfficialEmbed ||
      useNativeDirectHls
    ) {
      return;
    }

    const mySeq = ++loadSeqRef.current;

    const isGeoUnblockProfile =
      activeSource.playbackProfile === 'geo-unblock' ||
      activeSource.region === 'CH' ||
      channel.region === 'CH';

    const backendAvailable = hasBackendProxy();
    const shouldUseProxy =
      backendAvailable && (forceProxyFallback || activeSource.requiresProxy || isGeoUnblockProfile);

    async function loadIntoPersistentPlayer(recreate = false) {
      shaka.polyfill.installAll();

      if (!shaka.Player.isBrowserSupported()) {
        if (loadSeqRef.current === mySeq) {
          setStatus('error');
          setErrorDetail('Questo browser non supporta la riproduzione adattiva Shaka Player.');
        }
        return;
      }

      if (recreate && playerRef.current) {
        try {
          await playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }

      if (loadSeqRef.current !== mySeq || !videoRef.current) return;

      // Clear any leftover HTTP src from native HLS before attaching Shaka MediaSource
      const currentRawSrc = videoRef.current.getAttribute('src');
      if (currentRawSrc && !currentRawSrc.startsWith('blob:')) {
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
      }

      let player = playerRef.current;
      if (!player) {
        player = new shaka.Player();
        await player.attach(videoRef.current);
        playerRef.current = player;
      } else if (!player.getMediaElement()) {
        // Re-attach cleanly after switching back from a native-HLS / RaiPlay channel
        await player.attach(videoRef.current);
      } else {
        // Fast clean unload of previous channel without tearing down MediaSource attachment
        try {
          await player.unload(false);
        } catch {
          // If MSE got into a bad state switching containers, cleanly recreate once
          try {
            await player.destroy();
          } catch {
            // ignore
          }
          player = new shaka.Player();
          await player.attach(videoRef.current);
          playerRef.current = player;
        }
      }

      if (loadSeqRef.current !== mySeq) return;

      // Remove previous channel's error listener before attaching the new one
      if (errorHandlerRef.current) {
        player.removeEventListener('error', errorHandlerRef.current);
        errorHandlerRef.current = null;
      }

      const clearKeys: Record<string, string> = {};
      if (activeSource.clearKey?.kid && activeSource.clearKey?.key) {
        clearKeys[activeSource.clearKey.kid] = activeSource.clearKey.key;
      }

      const drmServers: Record<string, string> = {};
      if (activeSource.widevineUrl) {
        drmServers['com.widevine.alpha'] = activeSource.widevineUrl;
      }

      // Reset cleanly so RSI geo-unblock settings never bleed into classic channels and vice versa!
      player.resetConfiguration();
      player.configure({
        preferredAudio: [
          {
            language: 'it',
            role: '',
            label: '',
            channelCount: 2,
            codec: '',
            spatialAudio: false,
          },
        ],
        abr: {
          enabled: true,
          defaultBandwidthEstimate: isGeoUnblockProfile ? 2200000 : 3200000,
        },
        streaming: {
          // Fast first-frame start (0.5s rebufferingGoal) eliminates zapping delay between channels
          bufferingGoal: isGeoUnblockProfile ? 10 : 14,
          rebufferingGoal: 0.5,
          bufferBehind: isGeoUnblockProfile ? 20 : 25,
          lowLatencyMode: false,
          stallEnabled: true,
          stallThreshold: isGeoUnblockProfile ? 0.8 : 1,
          stallSkip: 0.25,
          safeSeekOffset: 3,
          ignoreTextStreamFailures: true,
          retryParameters: {
            maxAttempts: isGeoUnblockProfile ? 5 : 4,
            baseDelay: 300,
            backoffFactor: 1.5,
            fuzzFactor: 0.25,
            timeout: isGeoUnblockProfile ? 14000 : 11000,
          },
        },
        manifest: {
          defaultPresentationDelay: isGeoUnblockProfile ? 10 : 0,
          retryParameters: {
            maxAttempts: isGeoUnblockProfile ? 5 : 4,
            baseDelay: 300,
            backoffFactor: 1.5,
            fuzzFactor: 0.25,
            timeout: isGeoUnblockProfile ? 14000 : 11000,
          },
          dash: {
            ignoreMinBufferTime: true,
          },
          hls: {
            ignoreTextStreamFailures: true,
            ignoreImageStreamFailures: true,
            ignoreManifestProgramDateTime: true,
            liveSegmentsDelay: 2,
          },
        },
        drm: {
          clearKeys,
          servers: drmServers,
        },
      });

      const buildProxiedUri = (rawUri: string, isManifest = false) => {
        const lower = rawUri.toLowerCase();
        const ext = isManifest
          ? activeSource.protocol === 'dash'
            ? 'stream.mpd'
            : 'stream.m3u8'
          : lower.includes('.mpd')
          ? 'stream.mpd'
          : lower.includes('.m3u8')
          ? 'stream.m3u8'
          : lower.includes('.ts')
          ? 'segment.ts'
          : lower.includes('.m4s')
          ? 'segment.m4s'
          : lower.includes('.mp4')
          ? 'segment.mp4'
          : lower.includes('.aac')
          ? 'audio.aac'
          : 'media';

        const params = new URLSearchParams({
          url: rawUri,
          region: activeSource.region,
        });
        if (channel.region === 'CH') {
          params.set('preset', 'rsi');
        }
        return buildApiUrl(`/api/proxy/${ext}?${params.toString()}`);
      };

      const networkingEngine = player.getNetworkingEngine();
      if (networkingEngine) {
        networkingEngine.clearAllRequestFilters();
        if (shouldUseProxy) {
          networkingEngine.registerRequestFilter((type, request) => {
            if (
              type === shaka.net.NetworkingEngine.RequestType.MANIFEST ||
              type === shaka.net.NetworkingEngine.RequestType.SEGMENT ||
              type === shaka.net.NetworkingEngine.RequestType.TIMING ||
              type === shaka.net.NetworkingEngine.RequestType.KEY
            ) {
              const isManifestReq = type === shaka.net.NetworkingEngine.RequestType.MANIFEST;
              request.uris = request.uris.map((uri) => {
                if (!uri || uri.includes('/api/proxy')) {
                  return uri;
                }
                if (/^https?:\/\//i.test(uri)) {
                  return buildProxiedUri(uri, isManifestReq);
                }
                return uri;
              });
            }
          });
        }
      }

      const advanceOrFail = () => {
        if (loadSeqRef.current !== mySeq) return;

        if (backendAvailable && !shouldUseProxy && !forceProxyFallback) {
          setForceProxyFallback(true);
          return;
        }

        if (activeSourceIndex + 1 < sources.length) {
          setForceProxyFallback(false);
          setActiveSourceIndex((prev) => prev + 1);
        } else if (officialEmbedUrl) {
          if (playerRef.current) {
            void playerRef.current.unload(false).catch(() => {});
          }
          setUseOfficialEmbed(true);
          setStatus('playing');
        } else {
          const blockedByHttpsStaticHost =
            !backendAvailable &&
            typeof window !== 'undefined' &&
            window.location.protocol === 'https:' &&
            sources.some((s) => s.url.startsWith('http://'));

          setStatus('error');
          setErrorDetail(
            blockedByHttpsStaticHost
              ? `Su GitHub Pages (HTTPS statico) il browser blocca i flussi diretti di ${channel.name}. Usa l'APK Android (dove funziona direttamente) oppure imposta VITE_API_BASE_URL con l'URL HTTPS del server.`
              : 'Il flusso di questo canale è momentaneamente non disponibile. Premi Riprova Diretta per ricollegarti automaticamente.'
          );
        }
      };

      const onError = (event: Event) => {
        if (loadSeqRef.current !== mySeq) return;
        const shakaErr = (event as CustomEvent<shaka.util.Error>).detail;
        if (!shakaErr || shakaErr.severity === shaka.util.Error.Severity.CRITICAL) {
          advanceOrFail();
        }
      };
      errorHandlerRef.current = onError;
      player.addEventListener('error', onError);

      setStatus('loading');
      setErrorDetail('');

      try {
        const targetUri = shouldUseProxy ? buildProxiedUri(activeSource.url, true) : activeSource.url;
        const mimeType =
          activeSource.protocol === 'dash'
            ? 'application/dash+xml'
            : 'application/vnd.apple.mpegurl';

        await player.load(targetUri, null, mimeType);

        if (loadSeqRef.current !== mySeq) return;

        // Collect available video qualities & audio tracks
        const tracks = player.getVariantTracks();
        const uniqueByHeight = new Map<number, QualityOption>();
        for (const t of tracks) {
          const h = t.height ?? 0;
          if (h > 0 && !uniqueByHeight.has(h)) {
            uniqueByHeight.set(h, {
              id: t.id,
              height: h,
              bandwidth: t.bandwidth,
              label: `${h}p`,
            });
          }
        }
        setQualities(Array.from(uniqueByHeight.values()).sort((a, b) => b.height - a.height));

        const audioTracks = player.getAudioTracks();
        const langs = Array.from(
          new Set(audioTracks.map((t) => t.language).filter((l): l is string => Boolean(l)))
        );
        setAudioLanguages(langs);
        const italianTrack = audioTracks.find((t) => t.language.toLowerCase().startsWith('it'));
        if (italianTrack) {
          player.selectAudioTrack(italianTrack);
          setSelectedAudioLang(italianTrack.language);
        } else if (langs[0]) {
          setSelectedAudioLang(langs[0]);
        }

        if (videoRef.current) {
          videoRef.current.volume = volumeRef.current;
          videoRef.current.muted = isMutedRef.current;
          try {
            await videoRef.current.play();
            setIsPlaying(true);
            setAutoMutedNotice(false);
            setStatus('playing');
          } catch {
            videoRef.current.muted = true;
            setIsMuted(true);
            setAutoMutedNotice(true);
            await videoRef.current.play().catch(() => {});
            setIsPlaying(!videoRef.current.paused);
            setStatus('playing');
          }
        }
      } catch (err) {
        if (loadSeqRef.current !== mySeq) return;
        // If switching between RSI MPEG-TS and CMAF caused a media pipeline glitch, retry cleanly once with a fresh player
        const shakaCode = (err as { code?: number })?.code;
        const isMediaPipelineError =
          !recreate && typeof shakaCode === 'number' && shakaCode >= 3000 && shakaCode < 4000;
        if (isMediaPipelineError) {
          void loadIntoPersistentPlayer(true);
          return;
        }
        advanceOrFail();
      }
    }

    void loadIntoPersistentPlayer(false);
  }, [
    activeSource,
    activeSourceIndex,
    sources.length,
    forceProxyFallback,
    useOfficialEmbed,
    useNativeDirectHls,
    officialEmbedUrl,
    reloadNonce,
    resolvedChannelId,
    channel.id,
    channel.region,
  ]);

  // Listen for native fullscreen changes & unlock orientation on exit
  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as WebkitDocument;
      const fsEl =
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement;

      const active = Boolean(fsEl);
      if (active) {
        setIsFullscreen(true);
        setViewportMetrics(measureViewport());
        window.setTimeout(() => setViewportMetrics(measureViewport()), 120);
        window.setTimeout(() => setViewportMetrics(measureViewport()), 350);
      } else {
        setIsFullscreen(false);
        setIsFixedFallbackFs(false);
        setViewportMetrics(measureViewport());
        try {
          if (screen.orientation && typeof screen.orientation.unlock === 'function') {
            screen.orientation.unlock();
          }
        } catch {
          // ignore
        }
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Guaranteed Horizontal Landscape Full Screen (works on Android, iOS Safari, iframes & Smart TVs)
  const toggleLandscapeFullscreen = useCallback(async () => {
    const stage = stageRef.current as WebkitFullscreenElement | null;
    const doc = document as WebkitDocument;

    if (!stage) return;

    const currentlyNativeFs = Boolean(
      doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
    );

    if (currentlyNativeFs || isFixedFallbackFs || isFullscreen) {
      if (currentlyNativeFs) {
        try {
          if (doc.exitFullscreen) {
            await doc.exitFullscreen();
          } else if (doc.webkitExitFullscreen) {
            await doc.webkitExitFullscreen();
          } else if (doc.mozCancelFullScreen) {
            await doc.mozCancelFullScreen();
          } else if (doc.msExitFullscreen) {
            await doc.msExitFullscreen();
          }
        } catch {
          // ignore
        }
      }
      setIsFixedFallbackFs(false);
      setIsFullscreen(false);
      setViewportMetrics(measureViewport());
      setLiveAnnouncement('Uscito da schermo intero');
      try {
        if (screen.orientation && typeof screen.orientation.unlock === 'function') {
          screen.orientation.unlock();
        }
      } catch {
        // ignore
      }
      return;
    }

    // Step 1: Enter native fullscreen on the outer stage container
    let enteredNative = false;
    try {
      if (stage.requestFullscreen) {
        await stage.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        enteredNative = true;
      } else if (stage.webkitRequestFullscreen) {
        await stage.webkitRequestFullscreen();
        enteredNative = true;
      } else if (stage.mozRequestFullScreen) {
        await stage.mozRequestFullScreen();
        enteredNative = true;
      } else if (stage.msRequestFullscreen) {
        await stage.msRequestFullscreen();
        enteredNative = true;
      }
    } catch {
      enteredNative = false;
    }

    // Step 2: Request hardware landscape orientation lock (tries landscape-primary then landscape)
    try {
      const orientationApi = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientationApi && typeof orientationApi.lock === 'function') {
        try {
          await orientationApi.lock('landscape-primary');
        } catch {
          await orientationApi.lock('landscape');
        }
      }
    } catch {
      // Handled seamlessly below by our inner horizontal 90° rotator!
    }

    // Step 3: Activate fullscreen state & re-measure viewport immediately + after OS transition
    if (!enteredNative) {
      setIsFixedFallbackFs(true);
    }
    setIsFullscreen(true);
    setViewportMetrics(measureViewport());
    window.setTimeout(() => setViewportMetrics(measureViewport()), 120);
    window.setTimeout(() => setViewportMetrics(measureViewport()), 350);
    setLiveAnnouncement('Schermo intero orizzontale attivo');
    bumpControlsVisibility();
  }, [isFixedFallbackFs, isFullscreen, bumpControlsVisibility]);

  // Keyboard & TV Remote accessible shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleLandscapeFullscreen();
      } else if (e.key === 'Escape') {
        if (showChannelSwitcher) {
          setShowChannelSwitcher(false);
        } else if (isFixedFallbackFs) {
          setIsFixedFallbackFs(false);
          setIsFullscreen(false);
        }
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setShowChannelSwitcher((prev) => !prev);
        bumpControlsVisibility();
      } else if (e.key === 'PageUp' || (isFullscreen && e.key === 'ArrowUp')) {
        e.preventDefault();
        onPrevChannel();
        bumpControlsVisibility();
      } else if (e.key === 'PageDown' || (isFullscreen && e.key === 'ArrowDown')) {
        e.preventDefault();
        onNextChannel();
        bumpControlsVisibility();
      } else if (e.key === 'm' || e.key === 'M') {
        if (videoRef.current) {
          const nextMuted = !videoRef.current.muted;
          videoRef.current.muted = nextMuted;
          setIsMuted(nextMuted);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    toggleLandscapeFullscreen,
    isFixedFallbackFs,
    isFullscreen,
    showChannelSwitcher,
    onPrevChannel,
    onNextChannel,
    bumpControlsVisibility,
  ]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
    }
    bumpControlsVisibility();
  };

  const handleToggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted) {
      setAutoMutedNotice(false);
    }
    bumpControlsVisibility();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    if (videoRef.current) {
      videoRef.current.volume = nextVol;
      videoRef.current.muted = nextVol === 0;
      setIsMuted(nextVol === 0);
      if (nextVol > 0) setAutoMutedNotice(false);
    }
  };

  const handleQualitySelect = (qualityId: number | 'auto') => {
    const player = playerRef.current;
    if (!player) return;
    setSelectedQualityId(qualityId);
    if (qualityId === 'auto') {
      player.configure({ abr: { enabled: true } });
    } else {
      player.configure({ abr: { enabled: false } });
      const target = player.getVariantTracks().find((t) => t.id === qualityId);
      if (target) {
        player.selectVariantTrack(target, true);
      }
    }
    setShowSettingsMenu(false);
  };

  const handleAudioLangSelect = (lang: string) => {
    const player = playerRef.current;
    if (!player) return;
    const matchTrack = player
      .getAudioTracks()
      .find((t) => t.language.toLowerCase() === lang.toLowerCase());
    if (matchTrack) {
      player.selectAudioTrack(matchTrack);
    }
    setSelectedAudioLang(lang);
    setShowSettingsMenu(false);
  };

  const hasTrackChoices = qualities.length > 1 || audioLanguages.length > 1;
  const isAnyFullscreen = isFullscreen || isFixedFallbackFs;
  const shouldRotateLandscape = isAnyFullscreen && viewportMetrics.isPortrait;
  const stageInlineVars = isAnyFullscreen
    ? ({
        '--fs-viewport-w': `${viewportMetrics.width}px`,
        '--fs-viewport-h': `${viewportMetrics.height}px`,
      } as React.CSSProperties)
    : undefined;

  return (
    <section aria-label="Lettore Diretta TV" className="w-full">
      {/* Screen-reader live region for accessible channel zapping announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <div
        ref={stageRef}
        style={stageInlineVars}
        onMouseMove={bumpControlsVisibility}
        onTouchStart={bumpControlsVisibility}
        className={`player-stage relative w-full bg-[#12161D] overflow-hidden select-none transition-shadow ${
          isFixedFallbackFs
            ? 'player-stage-fixed-fs'
            : isFullscreen
            ? 'w-screen h-screen rounded-none border-0'
            : useOfficialEmbed
            ? 'min-h-[460px] sm:min-h-[540px] rounded-2xl shadow-[0_22px_48px_-18px_rgba(0,0,0,0.85)] border border-[#2E3746]'
            : 'aspect-video rounded-2xl shadow-[0_22px_48px_-18px_rgba(0,0,0,0.85)] border border-[#2E3746]'
        }`}
      >
        {/* Inner stage rotates cleanly 90° to true horizontal landscape whenever fullscreen is active in portrait */}
        <div
          className={`player-inner-stage ${shouldRotateLandscape ? 'force-landscape-rotate' : ''}`}
        >
          {/* Video element controlled by persistent Shaka Player (or native direct HLS on Safari/iOS/SmartTV) */}
          <video
            ref={videoRef}
            playsInline
            autoPlay
            onClick={handleTogglePlay}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            className={
              useOfficialEmbed ? 'hidden' : 'w-full h-full object-contain bg-black'
            }
          />

          {/* Official RaiPlay direct live embed (plays directly from user's Italian IP with zero server geo-block) */}
          {useOfficialEmbed && officialEmbedUrl && (
            <div className="absolute inset-0 z-10 flex flex-col bg-black">
              <div className="h-12 shrink-0 bg-[#161A20] border-b border-[#2E3746] px-2.5 sm:px-3 flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center font-bold text-[10px] sm:text-[11px] shrink-0 ring-1 ring-white/15"
                    style={{ backgroundColor: channel.accentBg, color: channel.accentText }}
                  >
                    {channel.shortCode}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-blue-300 truncate">
                        {channel.name}
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold text-sky-400 whitespace-nowrap shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-400" aria-hidden="true" />
                        RAIPLAY LIVE
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onPrevChannel}
                    aria-label="Canale precedente"
                    title="Canale precedente"
                    className="tv-focusable hidden sm:flex min-h-[36px] min-w-[36px] rounded-lg hover:bg-[#2A3342] text-sky-200 items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNextChannel}
                    aria-label="Canale successivo"
                    title="Canale successivo"
                    className="tv-focusable hidden sm:flex min-h-[36px] min-w-[36px] rounded-lg hover:bg-[#2A3342] text-sky-200 items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChannelSwitcher((prev) => !prev)}
                    aria-label="Apri elenco rapido canali"
                    className="tv-focusable min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-[#232B38] hover:bg-[#2E3848] text-sky-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ListVideo className="w-3.5 h-3.5 text-sky-300" />
                    <span className="hidden sm:inline">Canali</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(channel.id)}
                    aria-label={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
                    className="tv-focusable min-h-[36px] min-w-[34px] sm:min-w-[36px] rounded-lg hover:bg-[#2A3342] text-white flex items-center justify-center transition-colors"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        isFavorite ? 'fill-sky-400 text-sky-400' : 'text-sky-200/75'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSchedule(channel)}
                    aria-label="Apri palinsesto canale"
                    className="tv-focusable hidden sm:inline-flex min-h-[36px] px-2 rounded-lg hover:bg-[#2A3342] text-sky-200 text-xs font-medium items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Calendar className="w-3.5 h-3.5 text-sky-300" />
                    <span className="hidden lg:inline">Palinsesto</span>
                  </button>
                  <a
                    href={officialEmbedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Apri diretta RaiPlay a schermo pieno nella scheda dedicata"
                    className="tv-focusable min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-[#232B38] hover:bg-[#2E3848] border border-sky-400/30 text-sky-200 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-sky-300" />
                    <span className="hidden sm:inline">RaiPlay</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void toggleLandscapeFullscreen()}
                    aria-label={
                      isFullscreen
                        ? 'Esci da schermo intero'
                        : 'Schermo intero orizzontale (Mobile e TV)'
                    }
                    className="tv-focusable min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-blue-600 hover:bg-sky-500 text-sky-50 font-semibold text-xs inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    {isFullscreen ? (
                      <Minimize className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {isFullscreen ? 'Riduci' : 'Full Screen'}
                    </span>
                  </button>
                </div>
              </div>

              <iframe
                key={channel.id}
                src={officialEmbedUrl}
                title={`Diretta ufficiale ${channel.name} su RaiPlay`}
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
                allowFullScreen
                referrerPolicy="origin-when-cross-origin"
                className="flex-1 w-full h-full border-0 bg-black"
              />
            </div>
          )}

          {/* One-tap unmute CTA when browser autoplay policy starts muted */}
          {!useOfficialEmbed && status === 'playing' && autoMutedNotice && isMuted && (
            <button
              type="button"
              onClick={handleToggleMute}
              className="tv-focusable absolute top-16 left-1/2 -translate-x-1/2 z-35 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600/95 hover:bg-sky-500 text-sky-50 font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-xl border border-sky-300/40 transition-colors whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4 text-sky-200" />
              Tocca per attivare l&apos;audio
            </button>
          )}

          {/* Fast Minimal Loading Overlay */}
          {(status === 'resolving' || status === 'loading') && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#161A20]/88 text-sky-100 px-6 text-center backdrop-blur-[2px]">
              <img
                src={APP_LOGO_URL}
                alt="Logo Zio Enzuccio TV"
                className="w-14 h-14 rounded-full object-cover ring-2 ring-sky-400/80 mb-3 shadow-lg"
              />
              <div className="flex items-center gap-2.5 text-sm sm:text-base font-semibold tracking-wide text-blue-300">
                <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
                <span>{channel.name} in diretta...</span>
              </div>
              <p className="mt-1.5 text-xs text-sky-300/80">
                {channel.network} · Lingua Italiana
              </p>
            </div>
          )}

          {/* Error / Recovery Overlay */}
          {status === 'error' && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-gradient-to-b from-[#161A20]/96 via-[#1D2430]/96 to-[#14181F]/98 text-sky-100 px-5 py-6 text-center">
              <div className="max-w-lg w-full">
                <div className="flex items-center justify-center gap-3 mb-3">
                  <span
                    className="inline-flex items-center justify-center w-11 h-11 rounded-xl font-bold text-sm shadow-md"
                    style={{ backgroundColor: channel.accentBg, color: channel.accentText }}
                  >
                    {channel.shortCode}
                  </span>
                  <div className="text-left">
                    <h3 className="text-lg font-bold text-blue-300 leading-tight">{channel.name}</h3>
                    <p className="text-xs text-sky-300/80">{channel.network}</p>
                  </div>
                </div>

                <p className="text-sm text-sky-200/85 leading-relaxed mb-5">{errorDetail}</p>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setForceProxyFallback(false);
                      setActiveSourceIndex(0);
                      setReloadNonce((n) => n + 1);
                    }}
                    className="tv-focusable inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#12161D] font-semibold text-sm transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Riprova Diretta
                  </button>

                  <a
                    href={getOfficialPortalUrl(channel)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tv-focusable inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-sky-400/40 hover:bg-white/10 text-sky-200 font-medium text-sm transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Portale Ufficiale
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Accessible Quick Channel Switcher Drawer inside the Player (works in Normal & Horizontal Full Screen!) */}
          {showChannelSwitcher && (
            <div
              role="dialog"
              aria-label="Cambio rapido canale"
              className="absolute inset-y-0 right-0 z-40 w-full max-w-xs sm:max-w-sm bg-[#181D26]/96 backdrop-blur-md border-l border-sky-400/30 flex flex-col text-left shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-3.5 py-2.5 border-b border-[#2E3746] flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-blue-400">Cambio Rapido Canali</h3>
                <button
                  type="button"
                  onClick={() => setShowChannelSwitcher(false)}
                  aria-label="Chiudi elenco canali"
                  className="tv-focusable min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-sky-300 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Group filter tabs (wrap vertically, no horizontal drag) */}
              <div className="px-3 py-2 border-b border-[#2E3746] flex flex-wrap items-center gap-1 shrink-0">
                {QUICK_SWITCH_GROUPS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSwitcherGroup(g.id)}
                    aria-pressed={switcherGroup === g.id}
                    className={`tv-focusable min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      switcherGroup === g.id
                        ? 'bg-blue-600 text-sky-50'
                        : 'bg-[#222936] text-sky-300/85 hover:text-sky-100'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              {/* Channel list */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {switcherChannels.map((ch) => {
                  const isCurrent = ch.id === channel.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        onSelectChannel(ch);
                        setShowChannelSwitcher(false);
                        bumpControlsVisibility();
                      }}
                      aria-current={isCurrent ? 'true' : undefined}
                      className={`tv-focusable w-full min-h-[44px] px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                        isCurrent
                          ? 'bg-sky-400/20 border border-sky-400/70 text-sky-100'
                          : 'hover:bg-white/10 text-sky-200 border border-transparent'
                      }`}
                    >
                      <span
                        className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-[11px] shrink-0"
                        style={{ backgroundColor: ch.accentBg, color: ch.accentText }}
                      >
                        {ch.shortCode}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-blue-300 truncate">{ch.name}</p>
                        <p className="text-[11px] text-sky-300/75 truncate">
                          {ch.lcn} · {ch.network}
                        </p>
                      </div>
                      {isCurrent && (
                        <span className="text-[10px] font-bold text-sky-400 uppercase shrink-0">
                          In onda
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top Broadcast Scrim Overlay */}
          {!useOfficialEmbed && (
          <div
            className={`absolute top-0 inset-x-0 z-30 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-2.5 sm:px-4 pt-2.5 sm:pt-3.5 pb-6 sm:pb-8 flex items-start justify-between gap-2 sm:gap-3 transition-opacity duration-200 ${
              showControls || status !== 'playing' || showChannelSwitcher
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <div
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center font-bold text-[11px] sm:text-xs shrink-0 shadow-md ring-1 ring-white/20"
                style={{ backgroundColor: channel.accentBg, color: channel.accentText }}
              >
                {channel.shortCode}
              </div>
              <div className="min-w-0 text-white">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <h2 className="text-sm sm:text-lg font-bold truncate leading-tight text-sky-50">
                    {channel.name}
                  </h2>
                  {status === 'playing' && (
                    <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 whitespace-nowrap shrink-0">
                      <span className="w-2 h-2 rounded-full bg-sky-400" aria-hidden="true" />
                      IN DIRETTA
                    </span>
                  )}
                </div>
                <p className="text-[11px] sm:text-xs text-sky-200/90 truncate">
                  {currentProgram
                    ? `${formatItalianTime(currentProgram.startTime)} · ${currentProgram.title}`
                    : `${channel.network} · Lingua Italiana`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowChannelSwitcher((prev) => !prev)}
                aria-expanded={showChannelSwitcher}
                aria-label="Apri elenco rapido canali"
                title="Cambia canale (tasto C)"
                className="tv-focusable min-h-[38px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-black/45 hover:bg-black/70 text-sky-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ListVideo className="w-4 h-4 text-sky-300" />
                <span className="hidden sm:inline">Canali</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleFavorite(channel.id)}
                aria-label={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
                aria-pressed={isFavorite}
                title={isFavorite ? 'Nei preferiti' : 'Aggiungi ai preferiti'}
                className="tv-focusable min-h-[38px] min-w-[38px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl bg-black/45 hover:bg-black/70 text-white flex items-center justify-center transition-colors"
              >
                <Star
                  className={`w-4 h-4 sm:w-5 sm:h-5 ${
                    isFavorite ? 'fill-sky-400 text-sky-400' : 'text-white/90'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => onOpenSchedule(channel)}
                aria-label="Apri palinsesto canale"
                title="Palinsesto"
                className="tv-focusable min-h-[38px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-black/45 hover:bg-black/70 text-sky-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Calendar className="w-4 h-4 text-sky-300" />
                <span className="hidden sm:inline">Palinsesto</span>
              </button>
            </div>
          </div>
          )}

          {/* Bottom Controls Scrim Overlay */}
          {!useOfficialEmbed && (
          <div
            className={`absolute bottom-0 inset-x-0 z-30 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-3 sm:px-4 pt-8 pb-3 transition-opacity duration-200 ${
              showControls || status !== 'playing' || showSettingsMenu
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            {/* Subtle current EPG progress line */}
            {currentProgram && (
              <div className="w-full h-1 bg-white/20 rounded-full overflow-hidden mb-2.5">
                <div
                  className="h-full bg-sky-400 rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-1.5 sm:gap-2 text-white">
              {/* Left controls: Play/Pause, Prev/Next Channel, Volume */}
              <div className="flex items-center gap-0.5 sm:gap-1.5">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'Pausa' : 'Riproduci'}
                  className="tv-focusable min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center transition-colors"
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={onPrevChannel}
                  aria-label="Canale precedente"
                  title="Canale precedente"
                  className="tv-focusable min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={onNextChannel}
                  aria-label="Canale successivo"
                  title="Canale successivo"
                  className="tv-focusable min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={isMuted ? 'Attiva audio' : 'Disattiva audio'}
                    className="tv-focusable min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center transition-colors"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-5 h-5 text-sky-300" />
                    ) : (
                      <Volume2 className="w-5 h-5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeChange}
                    aria-label="Volume"
                    className="hidden md:block w-20 accent-sky-400 cursor-pointer"
                  />
                </div>
              </div>

              {/* Right controls: Optional Video Quality / Audio selector & Horizontal Landscape Fullscreen */}
              <div className="flex items-center gap-1 sm:gap-1.5 relative shrink-0">
                {hasTrackChoices && (
                  <button
                    type="button"
                    onClick={() => setShowSettingsMenu((prev) => !prev)}
                    aria-label="Qualità video e audio"
                    aria-expanded={showSettingsMenu}
                    className="tv-focusable min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center transition-colors"
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void toggleLandscapeFullscreen()}
                  aria-label={
                    isFullscreen
                      ? 'Esci da schermo intero'
                      : 'Schermo intero orizzontale (Mobile e TV)'
                  }
                  title="Schermo intero orizzontale (tasto F)"
                  className="tv-focusable min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-blue-600 hover:bg-sky-500 text-sky-50 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-sm"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize className="w-4 h-4" />
                      <span className="hidden sm:inline">Riduci</span>
                    </>
                  ) : (
                    <>
                      <Maximize className="w-4 h-4" />
                      <span className="hidden sm:inline">Full Screen</span>
                    </>
                  )}
                </button>

                {/* Simple Quality / Audio Popover */}
                {showSettingsMenu && hasTrackChoices && (
                  <div className="absolute bottom-14 right-0 w-64 max-h-64 overflow-y-auto rounded-2xl bg-[#181D26]/95 backdrop-blur-md border border-sky-400/30 shadow-2xl p-3 text-left z-40">
                    {qualities.length > 1 && (
                      <div className={audioLanguages.length > 1 ? 'mb-3' : ''}>
                        <p className="text-xs font-semibold text-blue-400 mb-1.5">Qualità Video</p>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQualitySelect('auto')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                              selectedQualityId === 'auto'
                                ? 'bg-sky-400 text-[#12161D] font-semibold'
                                : 'bg-white/10 text-sky-200 hover:bg-white/20'
                            }`}
                          >
                            Auto
                          </button>
                          {qualities.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => handleQualitySelect(q.id)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-mono tabular-nums ${
                                selectedQualityId === q.id
                                  ? 'bg-sky-400 text-[#12161D] font-semibold'
                                  : 'bg-white/10 text-sky-200 hover:bg-white/20'
                              }`}
                            >
                              {q.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {audioLanguages.length > 1 && (
                      <div className={qualities.length > 1 ? 'pt-2.5 border-t border-[#2E3746]' : ''}>
                        <p className="text-xs font-semibold text-blue-400 mb-1.5">Lingua Audio</p>
                        <div className="flex flex-wrap gap-1.5">
                          {audioLanguages.map((lang) => (
                            <button
                              key={lang}
                              type="button"
                              onClick={() => handleAudioLangSelect(lang)}
                              className={`px-2.5 py-1 rounded-lg text-xs uppercase ${
                                selectedAudioLang === lang
                                  ? 'bg-sky-400 text-[#12161D] font-semibold'
                                  : 'bg-white/10 text-sky-200 hover:bg-white/20'
                              }`}
                            >
                              {lang}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Dark Gray info strip directly below the video stage with Blue & Light Sky-Blue text */}
      <div className="mt-3.5 bg-[#1F2530] rounded-2xl border border-[#2E3746] px-3.5 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-sky-300/85">
            <span className="font-mono font-semibold text-blue-400 tabular-nums">
              Canale {channel.lcn}
            </span>
            <span aria-hidden="true">·</span>
            <span>{channel.network}</span>
            <span aria-hidden="true">·</span>
            <span>{channel.language}</span>
          </div>
          <div className="mt-1 flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline gap-x-3 gap-y-0.5 min-w-0">
            <p className="text-sm sm:text-base font-bold text-blue-300 truncate max-w-full">
              {currentProgram ? `In onda: ${currentProgram.title}` : channel.name}
            </p>
            {nextProgram && (
              <p className="text-xs text-sky-300/80 truncate max-w-full">
                A seguire alle{' '}
                <span className="font-mono tabular-nums text-sky-200">
                  {formatItalianTime(nextProgram.startTime)}
                </span>
                : {nextProgram.title}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowChannelSwitcher((prev) => !prev)}
            className="tv-focusable min-h-[44px] min-w-0 px-3 sm:px-3.5 py-2 rounded-xl border border-[#344054] bg-[#252D3A] hover:border-sky-400/70 text-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ListVideo className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">Cambia Canale</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSchedule(channel)}
            className="tv-focusable min-h-[44px] min-w-0 px-3 sm:px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sky-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Calendar className="w-4 h-4 text-sky-200 shrink-0" />
            <span className="truncate">Palinsesto</span>
          </button>
        </div>
      </div>
    </section>
  );
};
