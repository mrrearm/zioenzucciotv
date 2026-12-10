import React, { useMemo, useState } from 'react';
import { Calendar, Clock, Play, Star, X } from 'lucide-react';
import type { Channel, EpgProgram } from '../types/tv';
import {
  formatItalianDateHeader,
  formatItalianTime,
  getCurrentAndNextProgram,
} from '../utils/epgUtils';

interface ChannelScheduleDrawerProps {
  channel: Channel | null;
  programs: EpgProgram[];
  isFavorite: boolean;
  onClose: () => void;
  onWatchChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
}

export const ChannelScheduleDrawer: React.FC<ChannelScheduleDrawerProps> = ({
  channel,
  programs,
  isFavorite,
  onClose,
  onWatchChannel,
  onToggleFavorite,
}) => {
  if (!channel) return null;

  const nowMs = Date.now();
  const { current, progressPercent } = getCurrentAndNextProgram(programs, nowMs);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Palinsesto ${channel.name}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[86dvh] sm:h-full bg-[#1F2530] border-t sm:border-t-0 sm:border-l border-[#2E3746] rounded-t-3xl sm:rounded-none sm:rounded-l-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden w-10 h-1.5 bg-[#3B4659] rounded-full mx-auto mt-3" />

        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[#2E3746] flex items-center justify-between gap-3 bg-[#1A202A]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ring-1 ring-white/10"
              style={{ backgroundColor: channel.accentBg, color: channel.accentText }}
            >
              {channel.shortCode}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-blue-400 truncate">
                Palinsesto · {channel.name}
              </h2>
              <p className="text-xs text-sky-300/80">
                {formatItalianDateHeader()} · {channel.network}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi scheda palinsesto"
            className="tv-focusable min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#2A3342] text-sky-300 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Strip */}
        <div className="px-4 sm:px-5 py-3 bg-[#1F2530] border-b border-[#2E3746] flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onWatchChannel(channel);
              onClose();
            }}
            className="tv-focusable flex-1 min-w-0 min-h-[44px] px-3 sm:px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sky-50 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span className="truncate">Guarda in Diretta</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(channel.id)}
            className="tv-focusable min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl border border-[#344054] bg-[#252D3A] hover:border-sky-400/60 text-sky-200 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Star
              className={`w-4 h-4 shrink-0 ${
                isFavorite ? 'fill-sky-400 text-sky-400' : 'text-sky-300/60'
              }`}
            />
            {isFavorite ? 'Preferito' : 'Salva'}
          </button>
        </div>

        {/* Program Timeline List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 divide-y divide-[#2B3444]">
          {programs.length === 0 ? (
            <div className="py-12 text-center text-sky-300/75 text-sm">
              Programmazione giornaliera in aggiornamento.
            </div>
          ) : (
            programs.map((program, idx) => {
              const isLive = current?.id === program.id;
              const isPast = new Date(program.endTime).getTime() < nowMs;

              return (
                <div
                  key={`${program.id}-${idx}`}
                  className={`py-4 first:pt-1 ${isPast ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-[78px] sm:w-24 shrink-0 pt-0.5">
                      <p
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isLive ? 'text-sky-400' : 'text-sky-300/75'
                        }`}
                      >
                        {formatItalianTime(program.startTime)} – {formatItalianTime(program.endTime)}
                      </p>
                      {isLive && (
                        <p className="mt-1 text-[11px] font-bold text-blue-400">
                          In onda ora
                        </p>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3
                        className={`text-sm font-bold leading-snug ${
                          isLive ? 'text-blue-300' : 'text-sky-100'
                        }`}
                      >
                        {program.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-sky-400/80">
                        {program.category}
                      </p>
                      <p className="mt-1.5 text-xs text-sky-200/75 leading-relaxed">
                        {program.description}
                      </p>

                      {isLive && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-[#161A20] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-blue-500 to-sky-400 rounded-full"
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-medium text-sky-300 tabular-nums">
                            {progressPercent}%
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

interface FullEpgViewProps {
  channels: Channel[];
  epgByChannel: Record<string, EpgProgram[]>;
  favorites: string[];
  nowMs: number;
  onWatchChannel: (channel: Channel) => void;
  onOpenSchedule: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
}

export const FullEpgView: React.FC<FullEpgViewProps> = ({
  channels,
  epgByChannel,
  favorites,
  nowMs,
  onWatchChannel,
  onOpenSchedule,
  onToggleFavorite,
}) => {
  const [groupFilter, setGroupFilter] = useState<'all' | 'featured' | 'rai' | 'mediaset' | 'la7-altri'>('all');

  const filteredChannels = useMemo(() => {
    if (groupFilter === 'all') return channels;
    return channels.filter((c) => c.category === groupFilter);
  }, [channels, groupFilter]);

  return (
    <section aria-label="Palinsesto Completo" className="space-y-5">
      <div className="bg-[#1F2530] rounded-2xl border border-[#2E3746] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-blue-400">Guida TV e Palinsesto</h2>
          <p className="text-sm text-sky-300/80 mt-0.5">
            {formatItalianDateHeader()} · Programmazione di oggi e prima serata per tutti i canali
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#161A20] border border-[#2E3746] rounded-xl w-full md:w-auto">
          {[
            { id: 'all', label: 'Tutti' },
            { id: 'featured', label: 'In Rilievo' },
            { id: 'rai', label: 'Rai' },
            { id: 'mediaset', label: 'Mediaset' },
            { id: 'la7-altri', label: 'LA7 e Altri' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroupFilter(tab.id as typeof groupFilter)}
              className={`tv-focusable flex-1 sm:flex-initial min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap text-center ${
                groupFilter === tab.id
                  ? 'bg-blue-600 text-sky-50 shadow-xs'
                  : 'text-sky-300/80 hover:text-sky-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredChannels.map((ch) => {
          const programs = epgByChannel[ch.id] ?? [];
          const { current, next, progressPercent } = getCurrentAndNextProgram(programs, nowMs);
          const isFav = favorites.includes(ch.id);

          return (
            <article
              key={ch.id}
              className="min-w-0 overflow-hidden bg-[#1F2530] rounded-2xl border border-[#2E3746] p-4 sm:p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ring-1 ring-white/10"
                    style={{ backgroundColor: ch.accentBg, color: ch.accentText }}
                  >
                    {ch.shortCode}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-sky-300/75">
                      <span className="font-mono font-semibold text-blue-400 tabular-nums">
                        {ch.lcn}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{ch.network}</span>
                    </div>
                    <h3 className="text-base font-bold text-blue-300 truncate">{ch.name}</h3>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(ch.id)}
                    aria-label={isFav ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
                    className="tv-focusable min-h-[40px] min-w-[40px] rounded-lg hover:bg-[#2A3342] flex items-center justify-center"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        isFav ? 'fill-sky-400 text-sky-400' : 'text-sky-300/50'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onWatchChannel(ch)}
                    className="tv-focusable min-h-[40px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-sky-50 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Diretta
                  </button>
                </div>
              </div>

              {/* Current & Next Programs */}
              <div className="space-y-3 pt-3 border-t border-[#2C3544]">
                {current && (
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-sky-400">In onda ora</span>
                      <span className="font-mono text-sky-300/75 tabular-nums">
                        {formatItalianTime(current.startTime)} – {formatItalianTime(current.endTime)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-sky-100">{current.title}</p>
                    <p className="mt-0.5 text-xs text-sky-200/75 line-clamp-2">
                      {current.description}
                    </p>
                    <div className="mt-2 h-1.5 bg-[#161A20] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-blue-500 to-sky-400 rounded-full"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                )}

                {next && (
                  <div className="flex items-center justify-between gap-3 text-xs text-sky-300/80 pt-2 border-t border-[#2C3544]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="font-mono tabular-nums text-sky-300/75 shrink-0">
                        {formatItalianTime(next.startTime)}
                      </span>
                      <span className="font-medium text-sky-100 truncate">{next.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSchedule(ch)}
                      className="tv-focusable text-blue-400 hover:text-sky-300 font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Tutto il giorno
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
