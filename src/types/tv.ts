export type ChannelCategory = 'featured' | 'rai' | 'mediaset' | 'la7-altri';

export type StreamProtocol = 'dash' | 'hls';

export type PlaybackProfile = 'geo-unblock' | 'classic';

export interface StreamSource {
  id: string;
  label: string;
  url: string;
  protocol: StreamProtocol;
  region: 'CH' | 'IT';
  requiresProxy: boolean;
  playbackProfile?: PlaybackProfile;
  relinkerId?: string;
  srgUrn?: string;
  clearKey?: {
    kid: string;
    key: string;
  };
  widevineUrl?: string;
}

export interface Channel {
  id: string;
  lcn: string;
  name: string;
  shortCode: string;
  network: string;
  category: ChannelCategory;
  groupLabel: string;
  region: 'CH' | 'IT';
  language: string;
  description: string;
  accentBg: string;
  accentText: string;
  epgIds: string[];
  playlistMatchTerms: string[];
  streams: StreamSource[];
}

export interface EpgProgram {
  id: string;
  title: string;
  description: string;
  category: string;
  startTime: string;
  endTime: string;
}

export interface ChannelEpgResponse {
  channelId: string;
  source: 'live-xmltv' | 'palinsesto-italiano';
  updatedAt: string;
  programs: EpgProgram[];
}

export interface ResolvedStreamResponse {
  channelId: string;
  sources: StreamSource[];
  resolvedAt: string;
}
