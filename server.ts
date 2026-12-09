import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { CHANNELS, getChannelById } from './src/data/channels';
import { generateDailyFallbackEpg } from './src/data/epgSchedules';
import type { EpgProgram, StreamSource } from './src/types/tv';

const gunzipAsync = promisify(zlib.gunzip);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

// Allow GitHub Pages (mrrearm.github.io) and Android Capacitor WebView to consume /api/* when VITE_API_BASE_URL is configured
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'zio-enzuccio-tv' });
});

// ============================================================================
// SECURITY: SSRF PROTECTION & PUBLIC IP VERIFICATION
// ============================================================================

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL non valido');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protocollo non consentito');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Host non consentito');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Indirizzo privato non consentito');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new Error('Risoluzione DNS verso rete privata bloccata');
  }

  return parsed;
}

function buildBroadcastHeaders(targetUrl: URL, region: 'CH' | 'IT'): Record<string, string> {
  const host = targetUrl.hostname.toLowerCase();
  const isSwiss = region === 'CH' || host.includes('srg') || host.includes('rsi');

  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: '*/*',
    'Accept-Language': isSwiss ? 'it-CH,it;q=0.9,de-CH;q=0.5' : 'it-IT,it;q=0.9',
    // Regional header hints for geo-aware CDNs
    'X-Forwarded-For': isSwiss ? '185.15.58.224' : '151.38.39.114',
    'CF-IPCountry': isSwiss ? 'CH' : 'IT',
  };

  if (host.includes('mediaset')) {
    headers.Referer = 'https://mediasetinfinity.mediaset.it/';
    headers.Origin = 'https://mediasetinfinity.mediaset.it';
  } else if (host.includes('rai.it') || host.includes('rainews')) {
    headers.Referer = 'https://www.raiplay.it/';
    headers.Origin = 'https://www.raiplay.it';
  } else if (host.includes('srg') || host.includes('rsi')) {
    headers.Referer = 'https://www.rsi.ch/play/tv/live';
    headers.Origin = 'https://www.rsi.ch';
  } else if (host.includes('skycdn') || host.includes('sky.it')) {
    headers.Referer = 'https://tv8.it/';
    headers.Origin = 'https://tv8.it';
  } else if (host.includes('la7') || host.includes('cloudfront.net')) {
    headers.Referer = 'https://www.la7.it/';
    headers.Origin = 'https://www.la7.it';
  }

  return headers;
}

// ============================================================================
// PLAYLIST & STREAM RESOLVER CACHE (LIVE ITALIAN + SWISS CHANNELS)
// ============================================================================

interface PlaylistEntry {
  name: string;
  normalized: string;
  url: string;
  protocol: 'dash' | 'hls';
}

const PUBLIC_PLAYLIST_SOURCES = [
  'https://raw.githubusercontent.com/Tundrak/IPTV-Italia/main/iptvitaplus.m3u',
  'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists/playlist_italy.m3u8',
  'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists/playlist_switzerland.m3u8',
  'https://iptv-org.github.io/iptv/countries/it.m3u',
  'https://iptv-org.github.io/iptv/countries/ch.m3u',
];

let cachedPlaylistEntries: PlaylistEntry[] = [];
let playlistCacheTimestamp = 0;
const PLAYLIST_TTL_MS = 15 * 60 * 1000;

function normalizeChannelKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b(hd|fhd|uhd|4k|sd|it|ch|geo-blocked|not 24\/7|plus)\b/gi, '')
    .replace(/\[.*?\]|\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseM3uPlaylist(content: string): PlaylistEntry[] {
  const entries: PlaylistEntry[] = [];
  const lines = content.split(/\r?\n/);
  let currentName = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF:')) {
      const commaIdx = line.lastIndexOf(',');
      currentName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
    } else if (!line.startsWith('#') && /^https?:\/\//i.test(line)) {
      if (currentName) {
        const isDash = /\.mpd(\?|$)/i.test(line) || /manifest\.mpd/i.test(line);
        entries.push({
          name: currentName,
          normalized: normalizeChannelKey(currentName),
          url: line,
          protocol: isDash ? 'dash' : 'hls',
        });
      }
      currentName = '';
    }
  }

  return entries;
}

async function getLivePlaylistEntries(): Promise<PlaylistEntry[]> {
  const now = Date.now();
  if (cachedPlaylistEntries.length > 0 && now - playlistCacheTimestamp < PLAYLIST_TTL_MS) {
    return cachedPlaylistEntries;
  }

  const results = await Promise.allSettled(
    PUBLIC_PLAYLIST_SOURCES.map(async (sourceUrl) => {
      const response = await fetch(sourceUrl, {
        headers: { 'User-Agent': 'ZioEnzuccioTV/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) return [] as PlaylistEntry[];
      const text = await response.text();
      return parseM3uPlaylist(text);
    })
  );

  const combined: PlaylistEntry[] = [];
  const seenUrls = new Set<string>();
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const item of res.value) {
        if (!seenUrls.has(item.url)) {
          seenUrls.add(item.url);
          combined.push(item);
        }
      }
    }
  }

  if (combined.length > 0) {
    cachedPlaylistEntries = combined;
    playlistCacheTimestamp = now;
  }

  return cachedPlaylistEntries;
}

async function resolveSrgSsrStreams(channelId: string): Promise<StreamSource[]> {
  const srgChannels =
    channelId === 'rsi-la-1'
      ? ['urn:rsi:video:36cb6e20-4313-4360-87e1-521750b4250b', 'la-1']
      : ['urn:rsi:video:36cb6e20-4313-4360-87e1-521750b4250c', 'la-2'];

  const discovered: StreamSource[] = [];

  try {
    // Query SRG SSR Integration Layer 2.0 public TV livestream list for RSI
    const listRes = await fetch(
      'https://il.srgssr.ch/integrationlayer/2.0/rsi/mediaList/video/livestreams?vector=portalplay',
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'application/json',
          'Accept-Language': 'it-CH,it;q=0.9',
          'X-Forwarded-For': '185.15.58.224',
        },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (listRes.ok) {
      const data = (await listRes.json()) as {
        mediaList?: Array<{
          id?: string;
          urn?: string;
          title?: string;
          channel?: { title?: string };
        }>;
      };

      const targetNum = channelId === 'rsi-la-1' ? '1' : '2';
      const match = data.mediaList?.find((m) => {
        const hay = `${m.title ?? ''} ${m.channel?.title ?? ''}`.toLowerCase();
        return hay.includes(`la ${targetNum}`) || hay.includes(`la${targetNum}`);
      });

      const targetUrn = match?.urn || srgChannels[0];
      const compRes = await fetch(
        `https://il.srgssr.ch/integrationlayer/2.0/mediaComposition/byUrn/${encodeURIComponent(targetUrn)}.json?vector=portalplay`,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Accept: 'application/json',
            'Accept-Language': 'it-CH,it;q=0.9',
            'X-Forwarded-For': '185.15.58.224',
          },
          signal: AbortSignal.timeout(5000),
        }
      );

      if (compRes.ok) {
        const comp = (await compRes.json()) as {
          chapterList?: Array<{
            resourceList?: Array<{
              url?: string;
              protocol?: string;
              drmList?: unknown[];
            }>;
          }>;
        };

        const resources = comp.chapterList?.[0]?.resourceList ?? [];
        // Prefer DASH (MPD) without DRM first, then HLS (M3U8) without DRM, then any DASH/HLS
        const sorted = [...resources].sort((a, b) => {
          const aDrm = (a.drmList?.length ?? 0) > 0 ? 1 : 0;
          const bDrm = (b.drmList?.length ?? 0) > 0 ? 1 : 0;
          if (aDrm !== bDrm) return aDrm - bDrm;
          const aDash = a.protocol === 'DASH' || a.url?.includes('.mpd') ? 0 : 1;
          const bDash = b.protocol === 'DASH' || b.url?.includes('.mpd') ? 0 : 1;
          return aDash - bDash;
        });

        for (const r of sorted) {
          if (!r.url || !/^https?:\/\//i.test(r.url)) continue;
          const isDash = r.protocol === 'DASH' || /\.mpd(\?|$)/i.test(r.url);
          const isHls = r.protocol === 'HLS' || /\.m3u8(\?|$)/i.test(r.url);
          if (!isDash && !isHls) continue;

          discovered.push({
            id: `srg-live-${discovered.length}`,
            label: `${channelId === 'rsi-la-1' ? 'RSI LA 1' : 'RSI LA 2'} · SRG ${isDash ? 'DASH (MPD)' : 'HLS'}`,
            url: r.url,
            protocol: isDash ? 'dash' : 'hls',
            region: 'CH',
            requiresProxy: true,
          });
        }
      }
    }
  } catch {
    // Graceful fallback to playlist + static entries
  }

  return discovered;
}

async function resolveRaiRelinker(relinkerId: string, channelName: string): Promise<StreamSource | null> {
  try {
    const res = await fetch(
      `https://mediapolis.rai.it/relinker/relinkerServlet.htm?cont=${encodeURIComponent(relinkerId)}&output=64`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://www.raiplay.it/',
          'X-Forwarded-For': '151.38.39.114',
          'Accept-Language': 'it-IT,it;q=0.9',
        },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const text = await res.text();
    const match = text.match(/https?:\/\/[^\s"'<>]+?\.(?:m3u8|mpd)(?:[^\s"'<>]*)/i);
    if (match?.[0]) {
      const url = match[0].replace(/&amp;/g, '&');
      const isDash = /\.mpd(\?|$)/i.test(url);
      return {
        id: `rai-relinker-live-${relinkerId}`,
        label: `${channelName} · Rai ${isDash ? 'DASH (MPD)' : 'HLS Live'}`,
        url,
        protocol: isDash ? 'dash' : 'hls',
        region: 'IT',
        requiresProxy: true,
      };
    }
  } catch {
    // Fallback
  }
  return null;
}

// ============================================================================
// ROUTE: /api/resolve/:channelId — Dynamic Live Stream Resolver + Health Probe
// ============================================================================

interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  canPlayDirect: boolean;
  shortLiveWindow: boolean;
  checkedAt: number;
}

const streamHealthCache = new Map<string, ProbeResult>();
const STREAM_HEALTH_TTL_MS = 3 * 60 * 1000;

async function probeStreamHealthy(source: StreamSource): Promise<ProbeResult> {
  const cached = streamHealthCache.get(source.url);
  if (cached && Date.now() - cached.checkedAt < STREAM_HEALTH_TTL_MS) {
    return cached;
  }

  const startedAt = Date.now();
  let result: ProbeResult = {
    ok: false,
    latencyMs: 9999,
    canPlayDirect: false,
    shortLiveWindow: false,
    checkedAt: Date.now(),
  };

  try {
    const parsed = await assertSafePublicHttpUrl(source.url);
    const { response, finalUrl } = await fetchWithSafeRedirects(parsed, source.region);
    const latencyMs = Date.now() - startedAt;

    if (response.ok) {
      const text = await response.text();
      const isHls = text.includes('#EXTM3U');
      const isDash = /<MPD\b/i.test(text);

      if (isHls || isDash) {
        let verifiedPlayable = true;
        let inspectText = text;

        // Deep-check HLS master playlists by verifying the first variant playlist returns 200 #EXTM3U
        if (isHls && text.includes('#EXT-X-STREAM-INF')) {
          const firstSub = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l && !l.startsWith('#'));
          if (firstSub) {
            try {
              const subUrl = await assertSafePublicHttpUrl(new URL(firstSub, finalUrl).toString());
              const { response: subResp } = await fetchWithSafeRedirects(subUrl, source.region);
              if (!subResp.ok) {
                verifiedPlayable = false;
              } else {
                const subText = await subResp.text();
                if (!subText.includes('#EXTM3U')) {
                  verifiedPlayable = false;
                } else {
                  inspectText = subText;
                }
              }
            } catch {
              verifiedPlayable = false;
            }
          }
        }

        if (verifiedPlayable) {
          const acao = (response.headers.get('access-control-allow-origin') || '').trim();
          const isHttps = finalUrl.startsWith('https://');
          // CloudFront Rai feeds serve ADTS .aac audio segments with a broken video/MP2T Content-Type header,
          // so they must always route through /api/proxy where normalizeMediaContentType fixes it to audio/aac.
          const needsMimeFix = /cloudfront\.net/i.test(finalUrl);
          const canPlayDirect = source.region !== 'CH' && isHttps && acao === '*' && !needsMimeFix;

          const targetDurMatch = inspectText.match(/#EXT-X-TARGETDURATION:(\d+)/i);
          const targetDur = targetDurMatch ? Number(targetDurMatch[1]) : 0;
          const segmentCount = (inspectText.match(/#EXTINF:/gi) || []).length;
          const shortLiveWindow =
            source.region === 'CH' ||
            (segmentCount > 0 && segmentCount <= 5 && targetDur >= 5) ||
            /team-tv\.co|102\.129\.186\.182/i.test(finalUrl);

          result = {
            ok: true,
            latencyMs,
            canPlayDirect,
            shortLiveWindow,
            checkedAt: Date.now(),
          };
        }
      }
    }
  } catch {
    // Keep unhealthy default
  }

  streamHealthCache.set(source.url, result);
  return result;
}

interface CachedResolvedChannel {
  sources: StreamSource[];
  resolvedAt: number;
}

const resolvedChannelCache = new Map<string, CachedResolvedChannel>();
const RESOLVED_CHANNEL_TTL_MS = 2.5 * 60 * 1000;

async function resolveChannelSources(channelId: string): Promise<StreamSource[] | null> {
  const channel = getChannelById(channelId);
  if (!channel) return null;

  const cached = resolvedChannelCache.get(channel.id);
  if (cached && Date.now() - cached.resolvedAt < RESOLVED_CHANNEL_TTL_MS) {
    return cached.sources;
  }

  const collected: StreamSource[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (source: StreamSource) => {
    if (!source.url || seenUrls.has(source.url)) return;
    seenUrls.add(source.url);
    collected.push(source);
  };

  for (const s of channel.streams) {
    pushUnique(s);
  }

  const relinkerStream = channel.streams.find((s) => s.relinkerId);
  if (relinkerStream?.relinkerId) {
    const liveRai = await resolveRaiRelinker(relinkerStream.relinkerId, channel.name);
    if (liveRai) pushUnique(liveRai);
  }

  try {
    const entries = await getLivePlaylistEntries();
    const matched = entries.filter((entry) =>
      channel.playlistMatchTerms.some((term) => {
        const normTerm = normalizeChannelKey(term);
        return entry.normalized === normTerm || entry.normalized.startsWith(`${normTerm} `);
      })
    );

    for (const item of matched.slice(0, 4)) {
      pushUnique({
        id: `playlist-${channel.id}-${collected.length}`,
        label: `${channel.name} · Feed Live (${item.protocol.toUpperCase()})`,
        url: item.url,
        protocol: item.protocol,
        region: channel.region,
        requiresProxy: true,
      });
    }
  } catch {
    // Continue with built-in sources
  }

  const candidatesToProbe = collected.slice(0, 5);
  const probeResults = await Promise.all(
    candidatesToProbe.map(async (src) => ({
      src,
      probe: await probeStreamHealthy(src),
    }))
  );

  const isGeoProtectedChannel = channel.region === 'CH';

  const healthySources = probeResults
    .filter((r) => r.probe.ok)
    .sort((a, b) => {
      // Prefer fast muxed 2s HLS (cdn-redge.media) over heavy 5MB demuxed CloudFront streams when both are healthy
      const aScore = a.probe.latencyMs + (/cloudfront\.net/i.test(a.src.url) ? 350 : 0);
      const bScore = b.probe.latencyMs + (/cloudfront\.net/i.test(b.src.url) ? 350 : 0);
      return aScore - bScore;
    })
    .map(({ src, probe }) => ({
      ...src,
      requiresProxy: isGeoProtectedChannel ? true : !probe.canPlayDirect,
      playbackProfile:
        isGeoProtectedChannel || probe.shortLiveWindow
          ? ('geo-unblock' as const)
          : ('classic' as const),
    }));

  const remainingSources = [
    ...probeResults
      .filter((r) => !r.probe.ok)
      .map(({ src }) => ({
        ...src,
        requiresProxy: isGeoProtectedChannel ? true : src.requiresProxy,
        playbackProfile: isGeoProtectedChannel
          ? ('geo-unblock' as const)
          : ('classic' as const),
      })),
    ...collected.slice(5).map((src) => ({
      ...src,
      playbackProfile: isGeoProtectedChannel
        ? ('geo-unblock' as const)
        : ('classic' as const),
    })),
  ];

  const finalSources =
    healthySources.length > 0
      ? [...healthySources, ...remainingSources]
      : channel.category === 'rai'
      ? channel.streams.map((src) => ({
          ...src,
          playbackProfile: 'classic' as const,
        }))
      : remainingSources;
  resolvedChannelCache.set(channel.id, {
    sources: finalSources,
    resolvedAt: Date.now(),
  });
  return finalSources;
}

let warmUpInFlight: Promise<void> | null = null;

function warmAllChannelsInBackground(): Promise<void> {
  if (warmUpInFlight) return warmUpInFlight;

  warmUpInFlight = (async () => {
    // Warm in small parallel batches so we never overload upstream hosts
    const batchSize = 6;
    for (let i = 0; i < CHANNELS.length; i += batchSize) {
      const batch = CHANNELS.slice(i, i + batchSize);
      await Promise.allSettled(batch.map((ch) => resolveChannelSources(ch.id)));
    }
  })().finally(() => {
    warmUpInFlight = null;
  });

  return warmUpInFlight;
}

app.get('/api/resolve-all', (_req, res) => {
  void warmAllChannelsInBackground();
  const channelsMap: Record<string, StreamSource[]> = {};
  for (const ch of CHANNELS) {
    const cached = resolvedChannelCache.get(ch.id);
    if (cached && cached.sources.length > 0) {
      channelsMap[ch.id] = cached.sources;
    }
  }
  res.json({
    channels: channelsMap,
    warmedCount: Object.keys(channelsMap).length,
    totalChannels: CHANNELS.length,
    resolvedAt: new Date().toISOString(),
  });
});

app.get('/api/resolve/:channelId', async (req, res) => {
  const channelId = String(req.params.channelId || '').trim();
  const sources = await resolveChannelSources(channelId);
  if (!sources) {
    res.status(404).json({ error: 'Canale non trovato' });
    return;
  }

  res.json({
    channelId,
    sources,
    resolvedAt: new Date().toISOString(),
  });
});

// ============================================================================
// ROUTE: /api/proxy & /api/proxy/:filename — Extension-Aware Geo-Unblock Proxy
// ============================================================================

function inferProxyFilename(targetAbsoluteUrl: string): string {
  try {
    const pathname = new URL(targetAbsoluteUrl).pathname.toLowerCase();
    if (pathname.endsWith('.m3u8')) return 'stream.m3u8';
    if (pathname.endsWith('.mpd')) return 'stream.mpd';
    if (pathname.endsWith('.ts')) return 'segment.ts';
    if (pathname.endsWith('.m4s')) return 'segment.m4s';
    if (pathname.endsWith('.mp4')) return 'segment.mp4';
    if (pathname.endsWith('.aac')) return 'audio.aac';
    if (pathname.endsWith('.vtt')) return 'subs.vtt';
    if (pathname.endsWith('.key')) return 'enc.key';
  } catch {
    // ignore
  }
  return 'media';
}

function toProxyUrl(
  targetAbsoluteUrl: string,
  region: 'CH' | 'IT',
  headerOptions?: ProxyHeaderOptions
): string {
  const filename = inferProxyFilename(targetAbsoluteUrl);
  const params = new URLSearchParams({
    url: targetAbsoluteUrl,
    region,
  });
  if (headerOptions?.preset && headerOptions.preset !== 'auto') {
    params.set('preset', headerOptions.preset);
  }
  if (headerOptions?.customReferer) {
    params.set('referer', headerOptions.customReferer);
  }
  if (headerOptions?.customUserAgent) {
    params.set('ua', headerOptions.customUserAgent);
  }
  return `/api/proxy/${filename}?${params.toString()}`;
}

function rewriteHlsManifest(
  manifest: string,
  baseUrl: string,
  region: 'CH' | 'IT',
  headerOptions?: ProxyHeaderOptions
): string {
  return manifest
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside tags (#EXT-X-KEY, #EXT-X-MEDIA, #EXT-X-MAP, #EXT-X-I-FRAME-STREAM-INF)
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uriValue: string) => {
          try {
            const resolved = new URL(uriValue, baseUrl).toString();
            return `URI="${toProxyUrl(resolved, region, headerOptions)}"`;
          } catch {
            return `URI="${uriValue}"`;
          }
        });
      }

      // Rewrite segment or sub-playlist URL line
      try {
        const resolved = new URL(trimmed, baseUrl).toString();
        return toProxyUrl(resolved, region, headerOptions);
      } catch {
        return line;
      }
    })
    .join('\n');
}

function rewriteDashManifest(mpdXml: string, baseUrl: string): string {
  // Resolve relative <BaseURL> entries to absolute upstream URLs so Shaka's
  // requestFilter cleanly wraps every resolved segment URL through /api/proxy.
  let rewritten = mpdXml.replace(
    /<BaseURL([^>]*)>([^<]+)<\/BaseURL>/gi,
    (_match, attrs: string, innerUrl: string) => {
      try {
        const resolved = new URL(innerUrl.trim(), baseUrl).toString();
        return `<BaseURL${attrs}>${resolved}</BaseURL>`;
      } catch {
        return `<BaseURL${attrs}>${innerUrl}</BaseURL>`;
      }
    }
  );

  // If the MPD has no <BaseURL>, inject the upstream directory BaseURL so
  // relative SegmentTemplate initialization/media URLs resolve accurately.
  if (!/<BaseURL[\s>]/i.test(rewritten)) {
    const dirBase = new URL('./', baseUrl).toString();
    rewritten = rewritten.replace(/(<MPD\b[^>]*>)/i, `$1\n  <BaseURL>${dirBase}</BaseURL>`);
  }

  return rewritten;
}

const MAX_PROXY_BYTES = 25 * 1024 * 1024; // 25 MB cap per segment
const MAX_REDIRECT_HOPS = 5;

function sanitizeHeaderValue(raw: unknown, maxLen = 256): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[\r\n\0]/g, '').trim();
  if (!cleaned || cleaned.length > maxLen) return undefined;
  return cleaned;
}

interface ProxyHeaderOptions {
  preset?: string;
  customReferer?: string;
  customUserAgent?: string;
}

function applyProxyHeaderOverrides(
  baseHeaders: Record<string, string>,
  opts?: ProxyHeaderOptions
): Record<string, string> {
  if (!opts) return baseHeaders;
  const next = { ...baseHeaders };

  if (opts.preset === 'rsi') {
    next.Referer = 'https://www.rsi.ch/play/tv/live';
    next.Origin = 'https://www.rsi.ch';
  } else if (opts.preset === 'rai') {
    next.Referer = 'https://www.raiplay.it/';
    next.Origin = 'https://www.raiplay.it';
  } else if (opts.preset === 'mediaset') {
    next.Referer = 'https://mediasetinfinity.mediaset.it/';
    next.Origin = 'https://mediasetinfinity.mediaset.it';
  } else if (opts.preset === 'sky') {
    next.Referer = 'https://tv8.it/';
    next.Origin = 'https://tv8.it';
  }

  if (opts.customReferer && /^https?:\/\//i.test(opts.customReferer)) {
    next.Referer = opts.customReferer;
    try {
      next.Origin = new URL(opts.customReferer).origin;
    } catch {
      // ignore invalid origin
    }
  }

  if (opts.customUserAgent) {
    next['User-Agent'] = opts.customUserAgent;
  }

  return next;
}

async function fetchWithSafeRedirects(
  initialUrl: URL,
  region: 'CH' | 'IT',
  rangeHeader?: string,
  headerOptions?: ProxyHeaderOptions
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const upstreamHeaders = applyProxyHeaderOverrides(
      buildBroadcastHeaders(currentUrl, region),
      headerOptions
    );
    if (rangeHeader) {
      upstreamHeaders.Range = rangeHeader;
    }

    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      headers: upstreamHeaders,
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: currentUrl.toString() };
      }
      const nextUrlString = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicHttpUrl(nextUrlString);
      continue;
    }

    return { response, finalUrl: currentUrl.toString() };
  }

  throw new Error('Troppi reindirizzamenti');
}

function normalizeMediaContentType(rawContentType: string, finalUrl: string): string {
  const lower = rawContentType.toLowerCase();
  // Check .aac FIRST: CloudFront Rai audio playlists mislabel raw ADTS AAC segments as video/MP2T,
  // which breaks Shaka Player's audio demuxer unless normalized to audio/aac.
  if (/\.aac(\?|$)/i.test(finalUrl)) {
    return 'audio/aac';
  }
  if (lower.includes('mp2t') || /\.ts(\?|$)/i.test(finalUrl)) {
    return 'video/mp2t';
  }
  if (/\.m4s(\?|$)/i.test(finalUrl) || /\.mp4(\?|$)/i.test(finalUrl)) {
    return lower.includes('audio') ? 'audio/mp4' : 'video/mp4';
  }
  return rawContentType || 'application/octet-stream';
}

async function handleMediaProxy(req: express.Request, res: express.Response) {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const region: 'CH' | 'IT' = req.query.region === 'CH' ? 'CH' : 'IT';
  const headerOptions: ProxyHeaderOptions = {
    preset: sanitizeHeaderValue(req.query.preset, 24),
    customReferer: sanitizeHeaderValue(req.query.referer, 512),
    customUserAgent: sanitizeHeaderValue(req.query.ua, 300),
  };

  if (!rawUrl || rawUrl.length > 2048) {
    res.status(400).json({ error: 'Parametro url mancante o non valido' });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = await assertSafePublicHttpUrl(rawUrl);
  } catch (err) {
    res.status(403).json({
      error: err instanceof Error ? err.message : 'Destinazione bloccata',
    });
    return;
  }

  try {
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const { response: upstream, finalUrl } = await fetchWithSafeRedirects(
      parsedUrl,
      region,
      rangeHeader,
      headerOptions
    );

    const contentLengthHeader = upstream.headers.get('content-length');
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_PROXY_BYTES) {
      res.status(413).json({ error: 'Risorsa multimediale troppo grande' });
      return;
    }

    const rawContentType = upstream.headers.get('content-type') || 'application/octet-stream';

    res.status(upstream.status);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const requestedFilename = String(req.params.filename || '').toLowerCase();
    const requestedHlsManifest = requestedFilename === 'stream.m3u8';
    const requestedDashManifest = requestedFilename === 'stream.mpd';
    const isBinaryVideoResponse =
      /^video\/|^audio\//i.test(rawContentType) || /\.mp4(\?|$)/i.test(finalUrl);

    // Guard against upstream geo-block redirects that return binary MP4 (e.g. video_no_available.mp4)
    // when Shaka Player expects a UTF-8 HLS (.m3u8) or DASH (.mpd) manifest
    if ((requestedHlsManifest || requestedDashManifest) && isBinaryVideoResponse) {
      if (upstream.body) {
        await upstream.body.cancel().catch(() => {});
      }
      res.status(502).json({ error: 'Flusso sorgente non disponibile come manifest valido' });
      return;
    }

    const isHls =
      requestedHlsManifest || /\.m3u8(\?|$)/i.test(finalUrl) || /mpegurl/i.test(rawContentType);
    const isDash =
      requestedDashManifest || /\.mpd(\?|$)/i.test(finalUrl) || /dash\+xml/i.test(rawContentType);

    if (upstream.ok && isHls) {
      const manifestText = await upstream.text();
      if (manifestText.includes('#EXTM3U')) {
        const rewritten = rewriteHlsManifest(manifestText, finalUrl, region, headerOptions);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.send(rewritten);
        return;
      }
      res.status(502).json({ error: 'Manifest HLS non valido' });
      return;
    }

    if (upstream.ok && isDash) {
      const mpdText = await upstream.text();
      if (/<MPD\b/i.test(mpdText)) {
        const rewritten = rewriteDashManifest(mpdText, finalUrl);
        res.setHeader('Content-Type', 'application/dash+xml; charset=utf-8');
        res.send(rewritten);
        return;
      }
      res.status(502).json({ error: 'Manifest DASH non valido' });
      return;
    }

    const normalizedType = normalizeMediaContentType(rawContentType, finalUrl);
    res.setHeader('Content-Type', normalizedType);
    // Live manifests are never cached, whereas immutable media segments can be short-cached for instant smooth retries
    const isMediaSegment = /\.(ts|m4s|mp4|aac)(\?|$)/i.test(finalUrl);
    if (upstream.ok && isMediaSegment) {
      res.setHeader('Cache-Control', 'public, max-age=30');
    }
    if (contentLengthHeader) {
      res.setHeader('Content-Length', contentLengthHeader);
    }
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }

    // Stream binary media chunks directly to the browser for low TTFB and stutter-free RSI playback
    if (upstream.body) {
      res.flushHeaders();
      const reader = upstream.body.getReader();
      let totalBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_PROXY_BYTES) {
            await reader.cancel();
            if (!res.writableEnded) res.end();
            return;
          }
          if (!res.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
        if (!res.writableEnded) {
          res.end();
        }
        return;
      } catch {
        try {
          await reader.cancel();
        } catch {
          // ignore cancel error
        }
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
    }

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_PROXY_BYTES) {
      res.status(413).json({ error: 'Risorsa multimediale oltre il limite consentito' });
      return;
    }
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).json({
        error: 'Impossibile raggiungere il flusso sorgente',
        detail: err instanceof Error ? err.message : 'Timeout',
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

app.get('/api/proxy', handleMediaProxy);
app.get('/api/proxy/:filename', handleMediaProxy);

// ============================================================================
// ROUTE: /api/epg — Live Italian & Swiss XMLTV EPG with Fast Caching
// ============================================================================

interface CachedEpgStore {
  fetchedAt: number;
  byChannelId: Map<string, EpgProgram[]>;
}

const epgStore: CachedEpgStore = {
  fetchedAt: 0,
  byChannelId: new Map(),
};

let epgFetchInFlight: Promise<void> | null = null;
const EPG_TTL_MS = 60 * 60 * 1000; // 1 hour

const XMLTV_SOURCES = [
  'https://epgshare01.online/epgshare01/epg_ripper_IT1.xml.gz',
  'https://epgshare01.online/epgshare01/epg_ripper_CH1.xml.gz',
];

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

function parseXmltvDate(raw: string): Date | null {
  // Format: YYYYMMDDHHMMSS +0100
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{2})(\d{2})?/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, tzH, tzM = '00'] = m;
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${tzH}:${tzM}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseXmltvIntoStore(xmlContent: string, targetMap: Map<string, EpgProgram[]>) {
  // Map all known XMLTV channel ids -> our internal channel id
  const aliasToChannelId = new Map<string, string>();
  for (const ch of CHANNELS) {
    for (const epgId of ch.epgIds) {
      aliasToChannelId.set(epgId.toLowerCase(), ch.id);
    }
    aliasToChannelId.set(ch.name.toLowerCase(), ch.id);
  }

  const now = Date.now();
  const windowStart = now - 6 * 60 * 60 * 1000;
  const windowEnd = now + 24 * 60 * 60 * 1000;

  const progRegex =
    /<programme\s+start="([^"]+)"\s+stop="([^"]+)"\s+channel="([^"]+)"[^>]*>([\s\S]*?)<\/programme>/gi;
  let match: RegExpExecArray | null;

  while ((match = progRegex.exec(xmlContent)) !== null) {
    const [, startRaw, stopRaw, rawChannelId, innerXml] = match;
    const mappedId = aliasToChannelId.get(rawChannelId.toLowerCase());
    if (!mappedId) continue;

    const startDate = parseXmltvDate(startRaw);
    const stopDate = parseXmltvDate(stopRaw);
    if (!startDate || !stopDate) continue;
    if (stopDate.getTime() < windowStart || startDate.getTime() > windowEnd) continue;

    const titleMatch = innerXml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!titleMatch) continue;

    const descMatch = innerXml.match(/<desc[^>]*>([\s\S]*?)<\/desc>/i);
    const catMatch = innerXml.match(/<category[^>]*>([\s\S]*?)<\/category>/i);

    const list = targetMap.get(mappedId) ?? [];
    const startMs = startDate.getTime();
    const stopMs = stopDate.getTime();
    const uniqueId = `${mappedId}-${startMs}-${stopMs}`;

    // Skip duplicate programmes across overlapping XMLTV feeds or channel aliases
    if (list.some((p) => p.id === uniqueId || p.startTime === startDate.toISOString())) {
      continue;
    }

    list.push({
      id: uniqueId,
      title: decodeXmlEntities(titleMatch[1].trim()),
      description: descMatch
        ? decodeXmlEntities(descMatch[1].trim())
        : 'Programma in onda in lingua italiana.',
      category: catMatch ? decodeXmlEntities(catMatch[1].trim()) : 'TV',
      startTime: startDate.toISOString(),
      endTime: stopDate.toISOString(),
    });
    targetMap.set(mappedId, list);
  }

  for (const [id, list] of targetMap.entries()) {
    list.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    targetMap.set(id, list);
  }
}

async function refreshLiveEpgInBackground(): Promise<void> {
  if (epgFetchInFlight) return epgFetchInFlight;

  epgFetchInFlight = (async () => {
    const nextMap = new Map<string, EpgProgram[]>();
    await Promise.allSettled(
      XMLTV_SOURCES.map(async (url) => {
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'ZioEnzuccioTV/1.0' },
          signal: AbortSignal.timeout(10000),
        });
        if (!resp.ok) return;
        const buf = Buffer.from(await resp.arrayBuffer());
        const xmlBuf = url.endsWith('.gz') ? await gunzipAsync(buf) : buf;
        parseXmltvIntoStore(xmlBuf.toString('utf-8'), nextMap);
      })
    );

    if (nextMap.size > 0) {
      epgStore.byChannelId = nextMap;
      epgStore.fetchedAt = Date.now();
    }
  })().finally(() => {
    epgFetchInFlight = null;
  });

  return epgFetchInFlight;
}

app.get('/api/epg/:channelId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const channelId = String(req.params.channelId || '').trim();
  const channel = getChannelById(channelId);
  if (!channel) {
    res.status(404).json({ error: 'Canale non trovato' });
    return;
  }

  if (Date.now() - epgStore.fetchedAt > EPG_TTL_MS) {
    void refreshLiveEpgInBackground();
  }

  const livePrograms = epgStore.byChannelId.get(channel.id);
  if (livePrograms && livePrograms.length > 0) {
    res.json({
      channelId: channel.id,
      source: 'live-xmltv',
      updatedAt: new Date(epgStore.fetchedAt).toISOString(),
      programs: livePrograms,
    });
    return;
  }

  res.json({
    channelId: channel.id,
    source: 'palinsesto-italiano',
    updatedAt: new Date().toISOString(),
    programs: generateDailyFallbackEpg(channel.id, channel.name, channel.network),
  });
});

app.get('/api/epg', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (Date.now() - epgStore.fetchedAt > EPG_TTL_MS) {
    void refreshLiveEpgInBackground();
  }

  const now = new Date();
  const snapshot: Record<
    string,
    { source: 'live-xmltv' | 'palinsesto-italiano'; programs: EpgProgram[] }
  > = {};

  for (const ch of CHANNELS) {
    const live = epgStore.byChannelId.get(ch.id);
    if (live && live.length > 0) {
      snapshot[ch.id] = { source: 'live-xmltv', programs: live };
    } else {
      snapshot[ch.id] = {
        source: 'palinsesto-italiano',
        programs: generateDailyFallbackEpg(ch.id, ch.name, ch.network, now),
      };
    }
  }

  res.json({
    updatedAt: new Date().toISOString(),
    channels: snapshot,
  });
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVER
// ============================================================================

async function startServer() {
  // Kick off background EPG + channel stream warm-up without blocking server startup
  void refreshLiveEpgInBackground();
  void warmAllChannelsInBackground();
  setInterval(() => {
    void warmAllChannelsInBackground();
  }, RESOLVED_CHANNEL_TTL_MS).unref();

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // Serve a clean zero-WebSocket /@vite/client shim in middlewareMode (HMR disabled in proxied preview)
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zio Enzuccio TV attivo su http://0.0.0.0:${PORT}`);
  });
}

startServer();
