import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { FIELD_LIMITS } from '../types';
import { compressImageFile } from '../utils/image';

interface CameraCaptureModalProps {
  open: boolean;
  playerName?: string;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

function encodeCanvasToBudget(
  canvas: HTMLCanvasElement,
  maxChars: number
): string {
  let quality = 0.82;
  let out = canvas.toDataURL('image/jpeg', quality);
  let attempts = 0;

  while (out.length > maxChars && attempts < 6) {
    attempts += 1;
    if (quality > 0.45) {
      quality = Math.max(0.4, quality - 0.12);
      out = canvas.toDataURL('image/jpeg', quality);
    } else {
      const scaled = document.createElement('canvas');
      scaled.width = Math.max(320, Math.round(canvas.width * 0.8));
      scaled.height = Math.max(320, Math.round(canvas.height * 0.8));
      const sctx = scaled.getContext('2d');
      if (!sctx) break;
      sctx.fillStyle = '#FFFFFF';
      sctx.fillRect(0, 0, scaled.width, scaled.height);
      sctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
      canvas = scaled;
      out = canvas.toDataURL('image/jpeg', quality);
    }
  }
  return out;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  playerName,
  onClose,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileFallbackRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  );
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      setStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Live camera is not available in this browser. Use the button below to take a photo or choose an image.'
        );
        setStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            'Camera permission was denied. Allow camera access in your browser, or use the device camera button below.'
          );
        } else {
          setCameraError(
            'Could not open live camera. Use the button below to take a photo or upload an image.'
          );
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setPreviewDataUrl(null);
      setCameraError(null);
      return;
    }
    if (!previewDataUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facingMode, previewDataUrl]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const maxDim = 1280;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      const scale = maxDim / Math.max(width, height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = encodeCanvasToBudget(canvas, FIELD_LIMITS.maxDataUrlChars);
    stopStream();
    setPreviewDataUrl(dataUrl);
  };

  const handleFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: 1280,
        maxDataUrlChars: FIELD_LIMITS.maxDataUrlChars,
        initialQuality: 0.78,
      });
      stopStream();
      setCameraError(null);
      setPreviewDataUrl(compressed);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Unable to process image.'
      );
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              Take Receipt Photo
            </h3>
            {playerName && (
              <p className="text-[11px] text-slate-500 truncate">
                Saving to: {playerName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            aria-label="Close camera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera / Preview Viewport */}
        <div className="relative bg-slate-950 aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
          {previewDataUrl ? (
            <img
              src={previewDataUrl}
              alt="Captured receipt preview"
              className="w-full h-full object-contain bg-slate-900"
            />
          ) : cameraError ? (
            <div className="p-6 text-center space-y-3 max-w-sm">
              <Camera className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-200 leading-relaxed">
                {cameraError}
              </p>
              <button
                type="button"
                onClick={() => fileFallbackRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Open Device Camera / Gallery
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs text-slate-200">
                  Starting camera...
                </div>
              )}
            </>
          )}
        </div>

        <input
          ref={fileFallbackRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFallbackFile}
          className="hidden"
        />

        {/* Controls */}
        <div className="px-4 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
          {previewDataUrl ? (
            <>
              <button
                type="button"
                onClick={() => setPreviewDataUrl(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retake
              </button>
              <button
                type="button"
                onClick={() => {
                  onCapture(previewDataUrl);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Use Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) =>
                    m === 'environment' ? 'user' : 'environment'
                  )
                }
                disabled={Boolean(cameraError)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Flip Camera
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileFallbackRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Gallery
                </button>
                <button
                  type="button"
                  disabled={starting || Boolean(cameraError)}
                  onClick={handleCapture}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Capture
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
