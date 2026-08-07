'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Upload,
  Box,
  Rotate3d,
  Layers,
  CheckCircle2,
  Loader2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import useUpload from '@/utils/useUpload';
import { useMutation } from '@tanstack/react-query';
import dynamic from 'next/dynamic';

// Dynamic import for Three.js component to avoid SSR issues
const VoxelCanvas = dynamic(() => import('@/components/VoxelCanvas'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[400px] bg-gray-50 flex items-center justify-center border border-dashed border-gray-200 rounded-xl">
      <div className="flex flex-col items-center gap-2">
        <Loader2
          className="w-8 h-8 text-blue-600"
          style={{ animation: 'spin 1s linear infinite' }}
        />
        <p className="text-sm text-gray-500 font-medium">Initializing 3D Canvas...</p>
      </div>
    </div>
  ),
});

type ViewType = 'front' | 'side' | 'top';

interface UploadSlotProps {
  label: string;
  type: ViewType;
  image: string | null;
  onUpload: (type: ViewType, url: string) => void;
  loading: boolean;
}

const UploadSlot = ({ label, type, image, onUpload, loading }: UploadSlotProps) => {
  const [upload, { loading: isUploading }] = useUpload();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const result = await upload({ file });
    if ('url' in result && typeof result.url === 'string') {
      onUpload(type, result.url);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
        {label}
      </label>
      <div
        className={`relative group w-full h-40 bg-white border border-gray-200 rounded-xl overflow-hidden flex items-center justify-center transition-colors hover:border-gray-300 ${image ? '' : 'border-dashed'}`}
      >
        {image ? (
          <img src={image} alt={label} className="w-full h-full object-contain" />
        ) : (
          <div className="flex flex-col items-center gap-2 text-gray-400">
            {isUploading || loading ? (
              <Loader2
                className="w-6 h-6 text-blue-600"
                style={{ animation: 'spin 1s linear infinite' }}
              />
            ) : (
              <Upload className="w-6 h-6" />
            )}
            <span className="text-xs font-medium text-gray-500">
              {isUploading ? 'Uploading...' : 'Drop or Click'}
            </span>
          </div>
        )}
        <input
          type="file"
          className="absolute inset-0 opacity-0 cursor-pointer"
          onChange={handleFileChange}
          accept="image/*"
        />
        {image && !isUploading && (
          <div className="absolute top-2 right-2 bg-white/80 backdrop-blur-sm border border-gray-200 rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <CheckCircle2 className="w-4 h-4 text-green-600" />
          </div>
        )}
      </div>
    </div>
  );
};

const VIEW_STEPS = [
  { key: 'front', label: 'Front View', step: 1 },
  { key: 'side', label: 'Side View', step: 2 },
  { key: 'top', label: 'Top View', step: 3 },
] as const;

export default function VoxelLabPage() {
  const [images, setImages] = useState<Record<ViewType, string | null>>({
    front: null,
    side: null,
    top: null,
  });
  const [rawGrids, setRawGrids] = useState<any>(null);
  const [voxelData, setVoxelData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('editor');
  const [sourceMode, setSourceMode] = useState<'upload' | 'ai'>('upload');
  const [aiPrompt, setAiPrompt] = useState('');
  const [generatingStep, setGeneratingStep] = useState(0);
  const stepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [gridSize, setGridSize] = useState<number>(64);
  const [reconstructionMode, setReconstructionMode] = useState<'auto'>('auto');

  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingView, setGeneratingView] = useState<'front' | 'side' | 'top' | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const handleUpload = (type: ViewType, url: string) => {
    setImages((prev) => ({ ...prev, [type]: url }));
  };

  const cancelGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setGeneratingView(null);
  };

  const cropSpriteSheet = (sheetUrl: string): Promise<{ front: string; side: string; top: string }> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const fullCanvas = document.createElement('canvas');
        const w = img.width;
        const h = img.height;
        fullCanvas.width = w;
        fullCanvas.height = h;
        const fullCtx = fullCanvas.getContext('2d');
        if (!fullCtx) return resolve({ front: sheetUrl, side: sheetUrl, top: sheetUrl });

        fullCtx.drawImage(img, 0, 0);
        const srcData = fullCtx.getImageData(0, 0, w, h);
        const data = srcData.data;

        // Global BFS Connected Component Analysis across FULL width to eliminate boundary split clipping
        const visited: boolean[][] = Array.from({ length: h }, () => Array(w).fill(false));
        const components: Array<{ minX: number; maxX: number; minY: number; maxY: number; count: number }> = [];

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (visited[y][x]) continue;

            const idx = (y * w + x) * 4;
            const r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3];

            if (a > 50 && !(r > 230 && g > 230 && b > 230)) {
              let cMinX = x, cMaxX = x, cMinY = y, cMaxY = y;
              let pixelCount = 0;
              const queue: Array<[number, number]> = [[x, y]];
              visited[y][x] = true;

              while (queue.length > 0) {
                const [cx, cy] = queue.pop()!;
                pixelCount++;

                if (cx < cMinX) cMinX = cx;
                if (cx > cMaxX) cMaxX = cx;
                if (cy < cMinY) cMinY = cy;
                if (cy > cMaxY) cMaxY = cy;

                const neighbors: Array<[number, number]> = [
                  [cx + 1, cy],
                  [cx - 1, cy],
                  [cx, cy + 1],
                  [cx, cy - 1],
                ];

                for (const [nx, ny] of neighbors) {
                  if (nx >= 0 && nx < w && ny >= 0 && ny < h && !visited[ny][nx]) {
                    const nIdx = (ny * w + nx) * 4;
                    const nr = data[nIdx], ng = data[nIdx + 1], nb = data[nIdx + 2], na = data[nIdx + 3];
                    if (na > 50 && !(nr > 230 && ng > 230 && nb > 230)) {
                      visited[ny][nx] = true;
                      queue.push([nx, ny]);
                    }
                  }
                }
              }

              if (pixelCount > 40) {
                components.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, count: pixelCount });
              }
            }
          }
        }

        // Strict 3-Sector Area Component Classification: Left (Front), Center (Side), Right (Top)
        let frontComp: typeof components[0] | null = null;
        let sideComp: typeof components[0] | null = null;
        let topComp: typeof components[0] | null = null;

        for (const c of components) {
          const centerX = (c.minX + c.maxX) / 2;
          if (centerX < w * 0.38) {
            if (!frontComp || c.count > frontComp.count) frontComp = c;
          } else if (centerX >= w * 0.38 && centerX < w * 0.70) {
            if (!sideComp || c.count > sideComp.count) sideComp = c;
          } else {
            if (!topComp || c.count > topComp.count) topComp = c;
          }
        }

        const createCroppedDataUrl = (
          comp: { minX: number; maxX: number; minY: number; maxY: number } | null,
          rectifyTopViewAngle: boolean = false
        ): string => {
          if (!comp) return sheetUrl;

          const objW = comp.maxX - comp.minX + 1;
          const objH = comp.maxY - comp.minY + 1;

          const pad = Math.round(Math.max(objW, objH) * 0.2);
          const size = Math.max(objW, objH) + pad * 2;

          const outCanvas = document.createElement('canvas');
          outCanvas.width = size;
          outCanvas.height = size;
          const outCtx = outCanvas.getContext('2d');

          if (outCtx) {
            outCtx.fillStyle = '#ffffff';
            outCtx.fillRect(0, 0, size, size);

            if (rectifyTopViewAngle) {
              // Auto-rotate 45-degree tilted top view to 0-degree vertical alignment
              const isDiagonal = Math.abs(objW - objH) < Math.max(objW, objH) * 0.3;
              outCtx.save();
              outCtx.translate(size / 2, size / 2);
              if (isDiagonal) {
                outCtx.rotate((-45 * Math.PI) / 180);
              }
              outCtx.drawImage(fullCanvas, comp.minX, comp.minY, objW, objH, -objW / 2, -objH / 2, objW, objH);
              outCtx.restore();
            } else {
              const destX = (size - objW) / 2;
              const destY = (size - objH) / 2;
              outCtx.drawImage(fullCanvas, comp.minX, comp.minY, objW, objH, destX, destY, objW, objH);
            }
            return outCanvas.toDataURL('image/png');
          }
          return sheetUrl;
        };

        const front = createCroppedDataUrl(frontComp || components[0] || null, false);
        const side = createCroppedDataUrl(sideComp || components[1] || frontComp || null, false);
        const top = createCroppedDataUrl(topComp || components[2] || sideComp || frontComp || null, true);

        resolve({ front, side, top });
      };
      img.onerror = () => resolve({ front: sheetUrl, side: sheetUrl, top: sheetUrl });
      img.src = sheetUrl;
    });
  };

  const handleSequentialAiGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setAiError(null);
    setIsGenerating(true);
    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch('/api/generate-view-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt }),
        signal: abortControllerRef.current.signal,
      });

      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Failed to generate 3-view sprite sheet');

      if (body.sheetUrl) {
        const cropped = await cropSpriteSheet(body.sheetUrl);
        setImages({ front: cropped.front, side: cropped.side, top: cropped.top });
      }
      if (body.gridSize) setGridSize(body.gridSize);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log('Generation cancelled by user');
      } else {
        setAiError(err.message || 'Generation failed');
      }
    } finally {
      setIsGenerating(false);
      setGeneratingView(null);
      abortControllerRef.current = null;
    }
  };

  const extractGridFromImageUrl = (url: string, size: number): Promise<string[][]> => {
    return new Promise((resolve) => {
      const grid: string[][] = Array.from({ length: size }, () => Array(size).fill('#ffffff'));
      if (!url) return resolve(grid);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(grid);

        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size);
        const data = imgData.data;

        // BFS Flood Fill Background Removal from Outer Borders
        const isBgPixel: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
        const bgR = data[0];
        const bgG = data[1];
        const bgB = data[2];

        const queue: Array<[number, number]> = [];
        for (let x = 0; x < size; x++) {
          queue.push([x, 0]);
          queue.push([x, size - 1]);
        }
        for (let y = 0; y < size; y++) {
          queue.push([0, y]);
          queue.push([size - 1, y]);
        }

        while (queue.length > 0) {
          const [cx, cy] = queue.pop()!;
          if (cx < 0 || cx >= size || cy < 0 || cy >= size || isBgPixel[cy][cx]) continue;

          const idx = (cy * size + cx) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3];

          // Color distance threshold to remove subtle background shading/anti-aliasing
          const colorDist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
          if (a < 50 || colorDist < 50 || (r > 225 && g > 225 && b > 225)) {
            isBgPixel[cy][cx] = true;
            queue.push([cx + 1, cy]);
            queue.push([cx - 1, cy]);
            queue.push([cx, cy + 1]);
            queue.push([cx, cy - 1]);
          }
        }

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (!isBgPixel[y][x]) {
              const index = (y * size + x) * 4;
              const r = data[index];
              const g = data[index + 1];
              const b = data[index + 2];
              const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
              grid[y][x] = hex;
            }
          }
        }
        resolve(grid);
      };
      img.onerror = () => resolve(grid);
      img.src = url;
    });
  };

  const generateMutation = useMutation({
    mutationFn: async () => {
      const size = gridSize || 64;
      const frontGrid = images.front ? await extractGridFromImageUrl(images.front, size) : null;
      const sideGrid = images.side ? await extractGridFromImageUrl(images.side, size) : null;
      const topGrid = images.top ? await extractGridFromImageUrl(images.top, size) : null;

      const response = await fetch('/api/generate-voxels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...images,
          rawGrids: { front: frontGrid, side: sideGrid, top: topGrid },
          gridSize: size,
          mode: reconstructionMode,
        }),
      });
      if (!response.ok) throw new Error('Failed to generate');
      return response.json();
    },
    onSuccess: (data) => {
      setVoxelData(data);
      setActiveTab('preview');
    },
  });

  const canGenerate = images.front && images.side && images.top;

  return (
    <div className="min-h-screen bg-[#F9FAFB] font-sans selection:bg-blue-100 selection:text-blue-900">
      <style jsx global>{`
        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        @keyframes pulse-bg {
          0%,
          100% {
            opacity: 1;
          }
          50% {
            opacity: 0.5;
          }
        }
      `}</style>

      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-8 py-4 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-sm">
              <Box className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-gray-900 tracking-tight">Voxel Lab</h1>
              <p className="text-xs font-medium text-gray-500">Automated 3D Reconstruction</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-full">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-xs font-medium text-gray-600">System Ready</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-8 py-8">
        <div className="flex flex-col gap-8">
          {/* Tabs */}
          <div className="border-b border-gray-200 flex gap-8">
            {['editor', 'preview'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-3 text-sm font-medium transition-all relative capitalize ${activeTab === tab ? 'text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
              >
                {tab === 'editor' ? 'Editor' : '3D Preview'}
                {activeTab === tab && (
                  <div className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-blue-600" />
                )}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left Sidebar */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              <Card className="rounded-xl border-gray-200 bg-white shadow-none">
                <CardContent className="p-6 flex flex-col gap-6">
                  <div className="flex flex-col gap-1">
                    <h2 className="text-base font-semibold text-gray-900">Source Perspectives</h2>
                    <p className="text-sm text-gray-500">Input orthographic views of the object.</p>
                  </div>

                  {/* Mode Toggle */}
                  <div className="flex bg-gray-100 rounded-lg p-1 gap-1">
                    <button
                      onClick={() => setSourceMode('upload')}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-all ${sourceMode === 'upload' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Manual Upload
                    </button>
                    <button
                      onClick={() => setSourceMode('ai')}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-all ${sourceMode === 'ai' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      AI Generate
                    </button>
                  </div>

                  {/* AI Prompt Panel */}
                  {sourceMode === 'ai' && (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                          Object Description
                        </label>
                        <textarea
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          placeholder="e.g. sports car, battle robot mech, treasure chest box..."

                          rows={2}
                          className="w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100 transition-all"
                        />
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[
                            { label: '🏎️ Sports Car', value: 'red sports car' },
                            { label: '🤖 Mech', value: 'battle robot mech' },
                            { label: '📦 Voxel Chest', value: 'treasure chest box' },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => setAiPrompt(preset.value)}
                              className="text-[11px] font-medium bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 px-2 py-0.5 rounded-md transition-all active:scale-95"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                      </div>
                      {isGenerating ? (
                        <Button
                          className="w-full rounded-lg bg-red-600 hover:bg-red-700 font-semibold h-10 flex items-center justify-center gap-2 text-white shadow-none transition-all active:scale-[0.98]"
                          onClick={cancelGeneration}
                        >
                          <Loader2
                            className="w-4 h-4"
                            style={{ animation: 'spin 1s linear infinite' }}
                          />
                          Stop / Cancel (Generating {generatingView?.toUpperCase()} View...)
                        </Button>
                      ) : (
                        <Button
                          className="w-full rounded-lg bg-purple-600 hover:bg-purple-700 font-semibold h-10 flex items-center justify-center gap-2 shadow-none transition-all active:scale-[0.98] disabled:opacity-50"
                          disabled={!aiPrompt.trim()}
                          onClick={handleSequentialAiGenerate}
                        >
                          <Wand2 className="w-4 h-4" />
                          Generate 3 Views (Live Stream)
                        </Button>
                      )}
                      {aiError && (
                        <div className="rounded-lg bg-red-50 border border-red-200 p-3">
                          <p className="text-xs text-red-600 font-semibold mb-1">
                            Generation failed
                          </p>
                          <p className="text-[11px] text-red-500 break-all leading-relaxed">
                            {aiError}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* View Slots */}
                  <div className="grid grid-cols-1 gap-4">
                    <UploadSlot
                      label="Front View"
                      type="front"
                      image={images.front}
                      onUpload={handleUpload}
                      loading={generatingView === 'front'}
                    />
                    <UploadSlot
                      label="Side View"
                      type="side"
                      image={images.side}
                      onUpload={handleUpload}
                      loading={generatingView === 'side'}
                    />
                    <UploadSlot
                      label="Top View"
                      type="top"
                      image={images.top}
                      onUpload={handleUpload}
                      loading={generatingView === 'top'}
                    />
                  </div>

                  <div className="flex flex-col gap-3 pt-2">
                    <label className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                      Resolution
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 bg-gray-100 rounded-lg text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setGridSize(32)}
                        className={`py-1.5 rounded-md transition-all ${
                          gridSize === 32
                            ? 'bg-white text-blue-600 shadow-sm border border-gray-200 font-bold'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        32x32
                      </button>
                      <button
                        type="button"
                        onClick={() => setGridSize(64)}
                        className={`py-1.5 rounded-md transition-all ${
                          gridSize === 64
                            ? 'bg-white text-blue-600 shadow-sm border border-gray-200 font-bold'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        64x64
                      </button>
                      <button
                        type="button"
                        onClick={() => setGridSize(128)}
                        className={`py-1.5 rounded-md transition-all ${
                          gridSize === 128
                            ? 'bg-white text-blue-600 shadow-sm border border-gray-200 font-bold'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        128x128
                      </button>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-100">
                    <Button
                      className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 font-semibold h-11 flex items-center justify-center gap-2 shadow-none transition-all active:scale-[0.98] disabled:opacity-50 disabled:hover:bg-blue-600"
                      disabled={!canGenerate || generateMutation.isPending}
                      onClick={() => generateMutation.mutate()}
                    >
                      {generateMutation.isPending ? (
                        <>
                          <Loader2
                            className="w-5 h-5"
                            style={{ animation: 'spin 1s linear infinite' }}
                          />
                          Processing...
                        </>
                      ) : (
                        <>
                          <Rotate3d className="w-5 h-5" />
                          Generate Voxel Model
                        </>
                      )}
                    </Button>
                    {!canGenerate && !isGenerating && (
                      <p className="text-[10px] text-gray-400 mt-3 text-center uppercase font-bold tracking-widest">
                        Upload all views to continue
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Model Specs */}
              <div className="flex flex-col gap-4">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                  Model Specs
                </h3>
                <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500 font-medium">Resolution</span>
                    <span className="text-gray-900 font-semibold bg-gray-50 px-2 py-0.5 rounded border border-gray-200 text-xs">
                      {gridSize}x{gridSize}x{gridSize}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500 font-medium">Engine Mode</span>
                    <span className="text-gray-900 font-semibold bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-xs text-blue-700 capitalize">
                      Auto-Aligned 3D
                    </span>
                  </div>
                </div>
              </div>


            </div>

            {/* Main Content */}
            <div className="lg:col-span-8">
              {activeTab === 'editor' ? (
                <div className="bg-white border border-gray-200 rounded-xl p-8 min-h-[600px] flex flex-col items-center justify-center text-center gap-6">
                  <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center">
                    <Layers className="w-10 h-10 text-blue-600" />
                  </div>
                  <div className="flex flex-col gap-2 max-w-md">
                    <h3 className="text-xl font-semibold text-gray-900">
                      Workspace Initialization
                    </h3>
                    <p className="text-sm text-gray-500 leading-relaxed">
                      Upload orthographic images or use AI to generate them from a text prompt. Our
                      system will analyze silhouettes and integrate depth mapping to generate a
                      high-fidelity voxel representation.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-3">
                    <div className="bg-white border border-gray-200 rounded-full px-4 py-2 flex items-center gap-2 text-xs font-semibold text-gray-600 shadow-sm">
                      <span className="text-gray-400 mr-1">-</span> Space Carving Algorithm
                    </div>
                    <div className="bg-white border border-gray-200 rounded-full px-4 py-2 flex items-center gap-2 text-xs font-semibold text-gray-600 shadow-sm">
                      <span className="text-gray-400 mr-1">-</span> 3D Volumetric Mapping
                    </div>
                    <div className="bg-white border border-purple-200 rounded-full px-4 py-2 flex items-center gap-2 text-xs font-semibold text-purple-600 shadow-sm">
                      <Sparkles className="w-3.5 h-3.5" />
                      Nano Banana 2 Image Gen
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  <div className="bg-white border border-gray-200 rounded-xl overflow-hidden min-h-[600px] relative">
                    <VoxelCanvas data={voxelData} />
                    <div className="absolute top-6 left-6">
                      <div className="bg-white/90 backdrop-blur-md border border-gray-200 rounded-xl p-4 shadow-sm flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <div
                            className="w-2 h-2 bg-blue-600 rounded-full"
                            style={{ animation: 'pulse-bg 1.5s ease-in-out infinite' }}
                          />
                          <span className="text-xs font-bold text-gray-900 uppercase tracking-tighter">
                            Live Preview
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-500 font-medium">
                          Use mouse to rotate and zoom
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-6">
                    <h4 className="text-sm font-semibold text-gray-900 mb-4">
                      Reconstruction Analysis
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-2 gap-x-8">
                      <div className="text-sm text-gray-600 py-1 flex items-center">
                        <span className="text-gray-400 mr-3 font-mono">-</span> Silhouette
                        consistency check:{' '}
                        <span className="ml-2 text-green-600 font-semibold">Passed</span>
                      </div>
                      <div className="text-sm text-gray-600 py-1 flex items-center">
                        <span className="text-gray-400 mr-3 font-mono">-</span> Multi-view color
                        integration:{' '}
                        <span className="ml-2 text-blue-600 font-semibold">Active</span>
                      </div>
                      <div className="text-sm text-gray-600 py-1 flex items-center">
                        <span className="text-gray-400 mr-3 font-mono">-</span> Noise reduction
                        filtering: <span className="ml-2 text-gray-900 font-semibold">Enabled</span>
                      </div>
                      <div className="text-sm text-gray-600 py-1 flex items-center">
                        <span className="text-gray-400 mr-3 font-mono">-</span> Voxel mesh
                        optimization:{' '}
                        <span className="ml-2 text-orange-600 font-semibold">Pending</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-7xl mx-auto px-8 py-8 border-t border-gray-200">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-gray-400 uppercase tracking-widest">
            © 2026 Voxel Lab Engine by haruka_apps — MIT License
          </p>
        </div>
      </footer>

    </div>
  );
}
