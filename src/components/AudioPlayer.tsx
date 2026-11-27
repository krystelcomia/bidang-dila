import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { formatDuration } from '../lib/api';

interface AudioPlayerProps {
  src: string;
  knownDurationSeconds?: number;
  title?: string;
}

export function AudioPlayer({ src, knownDurationSeconds = 0, title }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(knownDurationSeconds);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(knownDurationSeconds || 0);
    setError(null);
  }, [src, knownDurationSeconds]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        setError(null);
        await el.play();
        setIsPlaying(true);
      } catch {
        setError('Hindi ma-play ang audio file.');
      }
    }
  };

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const cycleRate = () => {
    const rates = [0.75, 1, 1.25, 1.5];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (audioRef.current) {
      audioRef.current.muted = next;
    }
  };

  const effectiveDuration =
    duration > 0 && Number.isFinite(duration) ? duration : knownDurationSeconds || 0;
  const maxVal = effectiveDuration > 0 ? effectiveDuration : 1;

  return (
    <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/80 via-white to-sky-50/70 p-3.5 shadow-xs">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setIsPlaying(false);
          setError('May problema sa pag-load ng audio recording.');
        }}
      />

      {title && (
        <div className="text-xs font-semibold text-blue-800 mb-2 flex items-center justify-between">
          <span>{title}</span>
          <span className="text-slate-500 font-normal">
            {formatDuration(currentTime)} / {formatDuration(effectiveDuration)}
          </span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'I-pause ang audio' : 'I-play ang audio'}
          className="w-10 h-10 rounded-full bg-brand-gradient text-white flex items-center justify-center shadow-sm hover:opacity-95 active:scale-95 transition shrink-0 cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <div className="flex-1 min-w-0">
          <input
            type="range"
            min={0}
            max={maxVal}
            step={0.1}
            value={Math.min(currentTime, maxVal)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Audio progress"
            className="w-full accent-blue-600 cursor-pointer h-1.5 bg-blue-100 rounded-lg"
          />
          {!title && (
            <div className="flex justify-between text-[11px] font-medium text-slate-500 mt-1">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(effectiveDuration)}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={cycleRate}
          title="Bilis ng pag-play"
          className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 transition shrink-0 cursor-pointer"
        >
          {playbackRate}x
        </button>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Buksan ang tunog' : 'I-mute ang tunog'}
          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700 transition shrink-0 cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {error && <p className="text-xs text-rose-600 mt-2">{error}</p>}
    </div>
  );
}
