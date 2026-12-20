import { useEffect, useRef, useState } from 'react';
import { Camera, Square } from 'lucide-react';
import { useI18n } from '../i18n';

interface CameraTestProps {
  onMetric: (summary: string) => void;
}

export function CameraTest({ onMetric }: CameraTestProps) {
  const { t } = useI18n();
  const ct = t.tools.camera;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  };

  useEffect(() => stopCamera, []);

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setActive(true);
      onMetric(ct.metricActive);
    } catch (err) {
      setError(`${ct.errorPrefix} ${err instanceof Error ? err.message : ct.permissionDenied}`);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!active ? (
          <button
            type="button"
            onClick={() => void startCamera()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Camera className="h-3.5 w-3.5" /> {ct.startBtn}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500"
          >
            <Square className="h-3.5 w-3.5" /> {ct.stopBtn}
          </button>
        )}
        <span className="text-xs text-slate-400">{ct.hint}</span>
      </div>

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={
          active
            ? 'max-h-64 w-full rounded-xl border border-slate-800 bg-black object-contain'
            : 'hidden'
        }
      />
      {error && <p className="text-xs text-rose-400">{error}</p>}
    </div>
  );
}
