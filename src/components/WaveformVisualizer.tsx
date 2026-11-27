import { useEffect, useRef } from 'react';

export function WaveformVisualizer({
  analyser,
  active,
  paused,
}: {
  analyser: AnalyserNode | null;
  active: boolean;
  paused: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const bufferLength = analyser ? analyser.frequencyBinCount : 48;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (analyser && active && !paused) {
        analyser.getByteFrequencyData(dataArray);
      }

      const barCount = 36;
      const gap = 5;
      const barWidth = Math.max(4, (width - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let ratio = 0.08;
        if (analyser && active && !paused) {
          const idx = Math.min(bufferLength - 1, Math.floor((i / barCount) * bufferLength * 0.85));
          ratio = Math.max(0.08, dataArray[idx] / 255);
        } else if (paused) {
          ratio = 0.14;
        }

        const barHeight = Math.max(6, ratio * (height - 12));
        const x = i * (barWidth + gap);
        const y = (height - barHeight) / 2;

        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        if (active && !paused) {
          gradient.addColorStop(0, '#38bdf8');
          gradient.addColorStop(0.5, '#2563eb');
          gradient.addColorStop(1, '#1e40af');
        } else {
          gradient.addColorStop(0, '#cbd5e1');
          gradient.addColorStop(1, '#94a3b8');
        }

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 999);
        ctx.fill();
      }

      animId = window.requestAnimationFrame(draw);
    };

    animId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(animId);
    };
  }, [analyser, active, paused]);

  return (
    <div className="w-full rounded-2xl bg-slate-900/[0.03] border border-blue-100 px-4 py-3 flex items-center justify-center">
      <canvas
        ref={canvasRef}
        width={640}
        height={84}
        className="w-full max-w-xl h-20"
        aria-label="Audio waveform visualizer"
      />
    </div>
  );
}
