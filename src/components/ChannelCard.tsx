import React from 'react';
import { Calendar, Play, Star } from 'lucide-react';
import type { Channel, EpgProgram } from '../types/tv';
import { formatItalianTime, getCurrentAndNextProgram } from '../utils/epgUtils';

interface ChannelCardProps {
  channel: Channel;
  programs: EpgProgram[];
  isActive: boolean;
  isFavorite: boolean;
  nowMs: number;
  onSelect: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
  onOpenSchedule: (channel: Channel) => void;
}

/**
 * Elevated dark charcoal card specifically crafted for the 4 featured spotlight channels:
 * RSI LA 1, RSI LA 2, TV8, Canale 5 — rendered in distinct raised relief with blue & sky-blue accents.
 */
export const FeaturedChannelCard: React.FC<ChannelCardProps> = ({
  channel,
  programs,
  isActive,
  isFavorite,
  nowMs,
  onSelect,
  onToggleFavorite,
  onOpenSchedule,
}) => {
  const { current, progressPercent } = getCurrentAndNextProgram(programs, nowMs);

  return (
    <article
      className={`group relative min-w-0 rounded-2xl bg-[#232B38] transition-all duration-200 flex flex-col justify-between overflow-hidden ${
        isActive
          ? 'ring-2 ring-sky-400 shadow-[0_22px_42px_-14px_rgba(0,0,0,0.85),0_0_24px_-6px_rgba(56,189,248,0.35)] sm:-translate-y-1'
          : 'border border-sky-400/35 shadow-[0_18px_36px_-14px_rgba(0,0,0,0.78)] sm:hover:-translate-y-1 hover:shadow-[0_24px_44px_-12px_rgba(0,0,0,0.88)] hover:border-sky-400/70'
      }`}
    >
      {/* Top blue to light-sky-blue relief rim */}
      <div
        className={`h-1.5 w-full ${
          isActive
            ? 'bg-gradient-to-r from-blue-500 via-sky-400 to-sky-200'
            : 'bg-gradient-to-r from-blue-600 via-blue-400 to-sky-300'
        }`}
      />

      <div className="p-4 sm:p-5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelect(channel)}
            className="tv-focusable flex items-center gap-3.5 text-left min-w-0 flex-1 rounded-xl focus-visible:outline-none"
          >
            <div
              className="w-13 h-13 rounded-2xl flex items-center justify-center font-extrabold text-sm tracking-tight shrink-0 shadow-[0_10px_20px_-6px_rgba(0,0,0,0.65)] ring-1 ring-sky-300/25"
              style={{ backgroundColor: channel.accentBg, color: channel.accentText }}
            >
              {channel.shortCode}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-sky-300/85">
                <span className="font-mono font-semibold text-blue-400 tabular-nums">
                  {channel.lcn}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{channel.region === 'CH' ? 'Svizzera IT' : 'Italia'}</span>
              </div>
              <h3 className="text-lg font-bold text-blue-300 truncate mt-0.5 group-hover:text-sky-200 transition-colors">
                {channel.name}
              </h3>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(channel.id)}
            aria-label={
              isFavorite
                ? `Rimuovi ${channel.name} dai preferiti`
                : `Aggiungi ${channel.name} ai preferiti`
            }
            className="tv-focusable min-h-[44px] min-w-[44px] -mr-1.5 -mt-1.5 rounded-xl flex items-center justify-center hover:bg-[#2E3848] transition-colors shrink-0"
          >
            <Star
              className={`w-5 h-5 transition-colors ${
                isFavorite
                  ? 'fill-sky-400 text-sky-400'
                  : 'text-sky-300/50 hover:text-sky-300'
              }`}
            />
          </button>
        </div>

        {/* Now Playing EPG summary */}
        <div className="mt-4 pt-3.5 border-t border-[#313B4B] flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-sky-300/80">
              <span className="font-semibold text-sky-400">In onda ora</span>
              {current && (
                <span className="font-mono tabular-nums text-[11px] text-sky-300/75">
                  {formatItalianTime(current.startTime)} – {formatItalianTime(current.endTime)}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-semibold text-sky-100 line-clamp-1">
              {current ? current.title : channel.description}
            </p>
            {current && (
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#161A20] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSelect(channel)}
              className={`tv-focusable flex-1 min-w-0 min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-sky-400 text-[#12161D]'
                  : 'bg-blue-600 hover:bg-blue-500 text-sky-50'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span className="truncate">{isActive ? 'In onda' : 'Guarda Diretta'}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenSchedule(channel)}
              aria-label={`Apri palinsesto di ${channel.name}`}
              title="Palinsesto"
              className="tv-focusable min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-[#1A202A] hover:bg-[#2C3647] border border-[#313B4B] text-sky-300 hover:text-sky-100 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Palinsesto</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};

/**
 * Clean, single-elevation dark gray card for Rai, Mediaset, LA7, and other national channels.
 */
export const StandardChannelCard: React.FC<ChannelCardProps> = ({
  channel,
  programs,
  isActive,
  isFavorite,
  nowMs,
  onSelect,
  onToggleFavorite,
  onOpenSchedule,
}) => {
  const { current, progressPercent } = getCurrentAndNextProgram(programs, nowMs);

  return (
    <article
      className={`group min-w-0 overflow-hidden rounded-2xl transition-colors duration-150 p-3.5 flex flex-col justify-between ${
        isActive
          ? 'bg-[#242D3C] ring-2 ring-sky-400'
          : 'bg-[#1F2530] border border-[#2E3746] hover:border-sky-400/55 hover:bg-[#232A37]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelect(channel)}
          className="tv-focusable flex items-center gap-3 text-left min-w-0 flex-1 rounded-lg focus-visible:outline-none"
        >
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ring-1 ring-white/10"
            style={{ backgroundColor: channel.accentBg, color: channel.accentText }}
          >
            {channel.shortCode}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-sky-300/75">
              <span className="font-mono font-semibold text-blue-400 tabular-nums">
                {channel.lcn}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{channel.network}</span>
            </div>
            <h3 className="text-sm font-bold text-blue-300 truncate group-hover:text-sky-200 transition-colors">
              {channel.name}
            </h3>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onToggleFavorite(channel.id)}
          aria-label={
            isFavorite
              ? `Rimuovi ${channel.name} dai preferiti`
              : `Aggiungi ${channel.name} ai preferiti`
          }
          className="tv-focusable min-h-[40px] min-w-[40px] -mr-1 -mt-1 rounded-lg flex items-center justify-center hover:bg-[#2A3342] transition-colors shrink-0"
        >
          <Star
            className={`w-4 h-4 ${
              isFavorite ? 'fill-sky-400 text-sky-400' : 'text-sky-300/45 hover:text-sky-300'
            }`}
          />
        </button>
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#2C3544]">
        <p className="text-xs font-medium text-sky-200/90 truncate">
          {current ? current.title : channel.description}
        </p>
        {current && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-1 rounded-full bg-[#161A20] overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-400"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-sky-300/75 tabular-nums shrink-0">
              {formatItalianTime(current.startTime)}
            </span>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelect(channel)}
            className={`tv-focusable flex-1 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-sky-400 text-[#12161D]'
                : 'bg-blue-600/25 hover:bg-blue-600 text-sky-200 hover:text-sky-50 border border-blue-500/35'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {isActive ? 'In onda' : 'Guarda'}
          </button>

          <button
            type="button"
            onClick={() => onOpenSchedule(channel)}
            aria-label={`Palinsesto ${channel.name}`}
            className="tv-focusable min-h-[40px] px-2.5 py-1.5 rounded-lg text-sky-300 hover:text-sky-100 hover:bg-[#2A3342] text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Guida</span>
          </button>
        </div>
      </div>
    </article>
  );
};
