'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { File, FileText, Film, ImageIcon, Play } from 'lucide-react';
import { previewLimit, previewType } from '@/lib/shared/preview-kind';
import type { FileItem } from '@/lib/shared/types';

function VideoFrame({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const surface = canvas.current!;
    let release = () => {};
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();

      const video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;
      const timeout = window.setTimeout(() => release(), 8000);
      release = () => {
        clearTimeout(timeout);
        video.onloadeddata = null;
        video.onerror = null;
        video.removeAttribute('src');
        video.load();
        release = () => {};
      };
      video.onerror = release;
      video.onloadeddata = () => {
        const context = surface.getContext('2d');
        if (context && video.videoWidth && video.videoHeight) {
          const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
          surface.width = Math.max(1, Math.round(video.videoWidth * scale));
          surface.height = Math.max(1, Math.round(video.videoHeight * scale));
          context.drawImage(video, 0, 0, surface.width, surface.height);
          setReady(true);
        }
        release();
      };
      video.src = url;
    });
    observer.observe(surface);
    return () => {
      observer.disconnect();
      release();
    };
  }, [url]);

  return <canvas ref={canvas} className="drive-thumbnail-content" data-ready={ready} />;
}

export default function FileThumbnail({ file }: { file: FileItem }) {
  const { kind } = previewType(file.name);
  const [imageStatus, setImageStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const url = `/api/files/${file.id}/preview/content`;
  const Icon =
    kind === 'video'
      ? Film
      : kind === 'image'
        ? ImageIcon
        : file.kind === 'document'
          ? FileText
          : File;

  return (
    <span className={`drive-card-thumbnail ${kind}`} aria-hidden="true">
      <Icon size={32} />
      {kind === 'image' && file.size <= previewLimit(kind) && imageStatus !== 'failed' && (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          draggable={false}
          className="drive-thumbnail-content"
          data-ready={imageStatus === 'ready'}
          onLoad={() => setImageStatus('ready')}
          onError={() => setImageStatus('failed')}
        />
      )}
      {kind === 'video' && (
        <>
          <VideoFrame url={url} />
          <span className="drive-thumbnail-play">
            <Play size={14} fill="currentColor" />
          </span>
        </>
      )}
    </span>
  );
}
