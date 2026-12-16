import React, { useEffect, useRef, useState } from 'react';
import { Upload, RotateCcw, ZoomIn, ZoomOut, Move, Check, X } from 'lucide-react';

interface ImageCropUploaderProps {
  label: string;
  description: string;
  value: string;
  defaultImage: string;
  aspect: number;
  maxWidth: number;
  maxHeight: number;
  mimeType?: string;
  quality?: number;
  previewShape?: 'square' | 'wide';
  onChange: (dataUrl: string) => void;
}

export const ImageCropUploader: React.FC<ImageCropUploaderProps> = ({
  label,
  description,
  value,
  defaultImage,
  aspect,
  maxWidth,
  maxHeight,
  mimeType = 'image/webp',
  quality = 0.82,
  previewShape = 'wide',
  onChange
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [rawSrc, setRawSrc] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 320, h: 320 / aspect });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const [error, setError] = useState<string>('');

  const activeSrc = value.trim() || defaultImage;
  const isCustom = Boolean(value.trim());

  // Ukur ukuran bingkai preview saat modal terbuka
  useEffect(() => {
    if (!rawSrc || !frameRef.current) return;
    const measure = () => {
      if (!frameRef.current) return;
      const rect = frameRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rawSrc]);

  const clampOffset = (
    nextX: number,
    nextY: number,
    currentZoom: number,
    natural: { w: number; h: number },
    frame: { w: number; h: number }
  ) => {
    const baseScale = Math.max(frame.w / natural.w, frame.h / natural.h);
    const displayW = natural.w * baseScale * currentZoom;
    const displayH = natural.h * baseScale * currentZoom;
    const maxOffsetX = Math.max(0, (displayW - frame.w) / 2);
    const maxOffsetY = Math.max(0, (displayH - frame.h) / 2);
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nextX)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, nextY))
    };
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('File harus berupa gambar (JPG, PNG, atau WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setRawSrc(String(reader.result || ''));
      setImgSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    reader.onerror = () => setError('Gagal membaca file gambar.');
    reader.readAsDataURL(file);
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget;
    imgRef.current = el;
    setImgSize({ w: el.naturalWidth, h: el.naturalHeight });
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    if (imgSize) {
      setOffset(prev => clampOffset(prev.x, prev.y, nextZoom, imgSize, frameSize));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || !imgSize) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(
      clampOffset(
        dragStartRef.current.origX + dx,
        dragStartRef.current.origY + dy,
        zoom,
        imgSize,
        frameSize
      )
    );
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleApplyCrop = () => {
    if (!imgRef.current || !imgSize) return;
    const canvas = document.createElement('canvas');
    canvas.width = maxWidth;
    canvas.height = maxHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseScale = Math.max(frameSize.w / imgSize.w, frameSize.h / imgSize.h);
    const displayW = imgSize.w * baseScale * zoom;
    const displayH = imgSize.h * baseScale * zoom;
    const ratio = maxWidth / frameSize.w;

    const drawX = ((frameSize.w - displayW) / 2 + offset.x) * ratio;
    const drawY = ((frameSize.h - displayH) / 2 + offset.y) * ratio;
    const drawW = displayW * ratio;
    const drawH = displayH * ratio;

    ctx.clearRect(0, 0, maxWidth, maxHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgRef.current, drawX, drawY, drawW, drawH);

    let dataUrl = canvas.toDataURL(mimeType, quality);
    if (!dataUrl.startsWith(`data:${mimeType}`)) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    onChange(dataUrl);
    setRawSrc(null);
  };

  // Hitung posisi & ukuran gambar di dalam bingkai cropper
  const cropImageStyle: React.CSSProperties | undefined = (() => {
    if (!imgSize) return undefined;
    const baseScale = Math.max(frameSize.w / imgSize.w, frameSize.h / imgSize.h);
    const displayW = imgSize.w * baseScale * zoom;
    const displayH = imgSize.h * baseScale * zoom;
    return {
      position: 'absolute',
      width: `${displayW}px`,
      height: `${displayH}px`,
      left: `${(frameSize.w - displayW) / 2 + offset.x}px`,
      top: `${(frameSize.h - displayH) / 2 + offset.y}px`,
      maxWidth: 'none',
      userSelect: 'none',
      pointerEvents: 'none'
    };
  })();

  return (
    <div className="p-4 rounded-2xl bg-[#F4F9FF] border border-[#CFE3FA] space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-[#0E2440]">{label}</h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                isCustom
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-white text-[#8A7480] border border-[#CFE3FA]'
              }`}
            >
              {isCustom ? 'Custom' : 'Default'}
            </span>
          </div>
          <p className="text-[11px] text-[#435E7E] leading-relaxed">{description}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div
          className={`overflow-hidden border border-[#CFE3FA] bg-white shadow-sm shrink-0 ${
            previewShape === 'square' ? 'w-20 h-20 rounded-2xl' : 'w-44 h-24 rounded-xl'
          }`}
        >
          <img
            src={activeSrc}
            alt={label}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#4BA3F7] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{isCustom ? 'Ganti Gambar' : 'Upload Gambar'}</span>
          </button>

          {isCustom && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="px-3 py-2 rounded-xl bg-white hover:bg-[#EAF4FF] text-[#435E7E] hover:text-[#0E2440] border border-[#CFE3FA] text-xs font-medium flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
          )}
        </div>
      </div>

      {error && <p className="text-[11px] text-rose-600">{error}</p>}

      {/* Modal Framing & Crop */}
      {rawSrc && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#3A2631]/55 backdrop-blur-sm"
          onClick={e => {
            if (e.target === e.currentTarget) setRawSrc(null);
          }}
        >
          <div className="w-full max-w-lg bg-white border border-[#CFE3FA] rounded-2xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#CFE3FA] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0E2440]">Atur Framing — {label}</h3>
                <p className="text-[11px] text-[#435E7E] flex items-center gap-1 mt-0.5">
                  <Move className="w-3 h-3 text-[#1458BA]" />
                  <span>Geser foto untuk mengatur posisi, lalu gunakan slider untuk zoom.</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRawSrc(null)}
                className="p-1.5 rounded-lg text-[#435E7E] hover:text-[#0E2440] hover:bg-[#EAF4FF]"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex justify-center">
              <div
                ref={frameRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ aspectRatio: String(aspect) }}
                className={`relative overflow-hidden bg-[#0E2440]/10 border-2 border-[#1C73E8] touch-none ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                } ${previewShape === 'square' ? 'w-64 rounded-3xl' : 'w-full rounded-2xl'}`}
              >
                <img
                  src={rawSrc}
                  alt="Preview framing"
                  onLoad={handleImageLoad}
                  style={cropImageStyle}
                  draggable={false}
                />
                {/* Garis bantu rule-of-thirds tipis */}
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-35">
                  <div className="border-r border-b border-white/80" />
                  <div className="border-r border-b border-white/80" />
                  <div className="border-b border-white/80" />
                  <div className="border-r border-b border-white/80" />
                  <div className="border-r border-b border-white/80" />
                  <div className="border-b border-white/80" />
                  <div className="border-r border-white/80" />
                  <div className="border-r border-white/80" />
                  <div />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 px-1">
              <ZoomOut className="w-4 h-4 text-[#8A7480] shrink-0" />
              <input
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={zoom}
                onChange={e => handleZoomChange(Number(e.target.value))}
                className="flex-1 accent-[#1C73E8]"
              />
              <ZoomIn className="w-4 h-4 text-[#8A7480] shrink-0" />
              <span className="text-[11px] font-mono text-[#435E7E] w-10 text-right">
                {zoom.toFixed(1)}x
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#CFE3FA]">
              <button
                type="button"
                onClick={() => setRawSrc(null)}
                className="px-3.5 py-2 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] text-[#435E7E] border border-[#CFE3FA] text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyCrop}
                className="px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#4BA3F7] text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Terapkan Framing</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
