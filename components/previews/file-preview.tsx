'use client';
import { useEffect, useId, useRef, useState, type PointerEvent, type TouchEvent } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderClosed,
  LoaderCircle,
  RefreshCw,
  X,
  Info,
  Maximize,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Link from 'next/link';
import PreviewMedia, { usePrepared } from './preview-media';
import ImagePreview from './preview-image';
import { formatBytes, formatDate } from '@/lib/client/client';
import { FILE_PAGE_SIZE, type FileItem } from '@/lib/shared/types';
import { previewType, type PreviewKind } from '@/lib/shared/preview-kind';
const PreviewCode = dynamic(() => import('./preview-code'), {
  ssr: false,
  loading: () => <Loading />,
});
const PreviewPdf = dynamic(() => import('./preview-pdf'), {
  ssr: false,
  loading: () => <Loading />,
});
const PreviewTable = dynamic(() => import('./preview-table'), {
  ssr: false,
  loading: () => <Loading />,
});
type Info = { kind: PreviewKind; extension: string; supported: boolean; reason: string | null };
type Text = { text: string; truncated: boolean; encoding: string };
type Archive = {
  entries: { name: string; size: number; directory: boolean; encrypted: boolean }[];
  total: number;
  truncated: boolean;
};
function Loading() {
  return (
    <div className="preview-message" role="status">
      <LoaderCircle className="spin" size={25} />
      Loading preview…
    </div>
  );
}
async function readJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: 'same-origin' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The preview could not be loaded.');
  return data;
}
function FileDetails({ file }: { file: FileItem }) {
  return (
    <dl className="preview-details">
      <div>
        <dt>File type</dt>
        <dd>{file.name.includes('.') ? file.name.split('.').pop()?.toUpperCase() : 'File'}</dd>
      </div>
      <div>
        <dt>Size</dt>
        <dd>{formatBytes(file.size)}</dd>
      </div>
      <div>
        <dt>Uploaded</dt>
        <dd>{formatDate(file.created_at)}</dd>
      </div>
    </dl>
  );
}
function OfficePreview({ id }: { id: string }) {
  const prepared = usePrepared(id, 'document');
  return prepared.status === 'ready' && prepared.url ? (
    <PreviewPdf url={prepared.url} />
  ) : (
    <div className="preview-message" role={prepared.status === 'failed' ? 'alert' : 'status'}>
      {prepared.status === 'failed' ? (
        <>
          <FileText size={32} />
          {prepared.error}
        </>
      ) : (
        <>
          <LoaderCircle size={25} className="spin" />
          Preparing document preview…
        </>
      )}
    </div>
  );
}
function PreviewBody({ file }: { file: FileItem }) {
  const url = `/api/files/${file.id}/preview`;
  const [info, setInfo] = useState<Info | null>(null);
  const [text, setText] = useState<Text | null>(null);
  const [archive, setArchive] = useState<Archive | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [source, setSource] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setInfo(null);
    setText(null);
    setArchive(null);
    (async () => {
      const value = await readJson<Info>(url, controller.signal);
      if (value.supported && ['text', 'markdown', 'table'].includes(value.kind))
        setText(await readJson<Text>(`${url}/text`, controller.signal));
      if (value.supported && value.kind === 'archive')
        setArchive(await readJson<Archive>(`${url}/archive`, controller.signal));
      if (!controller.signal.aborted) setInfo(value);
    })().catch((error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [url, retry]);
  if (error)
    return (
      <div className="preview-fallback">
        <FileText size={40} />
        <h3>Preview couldn’t load</h3>
        <p role="alert">{error}</p>
        <button className="button secondary" onClick={() => setRetry(retry + 1)}>
          <RefreshCw size={16} />
          Retry preview
        </button>
        <FileDetails file={file} />
      </div>
    );
  if (!info) return <Loading />;
  if (!info.supported)
    return (
      <div className="preview-fallback">
        <FileText size={44} />
        <h3>No preview available</h3>
        <p>{info.reason} Download the original file to open it.</p>
        <FileDetails file={file} />
        <a className="button primary" href={`/api/files/${file.id}/download`}>
          <ArrowDownToLine size={16} />
          Download file
        </a>
      </div>
    );
  if (info.kind === 'image') return <ImagePreview url={`${url}/content`} name={file.name} />;
  if (info.kind === 'pdf') return <PreviewPdf url={`${url}/content`} />;
  if (info.kind === 'office') return <OfficePreview id={file.id} />;
  if (['audio', 'video'].includes(info.kind))
    return <PreviewMedia id={file.id} name={file.name} video={info.kind === 'video'} />;
  if (info.kind === 'workbook')
    return <PreviewTable kind="workbook" url={`${url}/content`} extension={info.extension} />;
  if (info.kind === 'archive' && archive) {
    const entries = archive.entries.filter((entry) =>
      entry.name.toLowerCase().includes(search.toLowerCase()),
    );
    const pages = Math.max(1, Math.ceil(entries.length / 100));
    return (
      <div className="preview-archive">
        <div className="preview-view-tools">
          <span>{archive.total} archive entries</span>
          <input
            type="search"
            aria-label="Search archive contents"
            placeholder="Search contents…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
          />
        </div>
        {archive.truncated && (
          <p className="preview-notice">
            Showing the first 1,000 entries. Download to see the full archive.
          </p>
        )}
        <div className="preview-table-scroll" tabIndex={0} role="region" aria-label="ZIP contents">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Size</th>
              </tr>
            </thead>
            <tbody>
              {entries.slice(page * 100, page * 100 + 100).map((entry, index) => (
                <tr key={index}>
                  <td>
                    <span className="preview-archive-name">
                      {entry.directory ? <FolderClosed size={16} /> : <FileText size={16} />}
                      {entry.name}
                      {entry.encrypted && <span className="muted"> · Encrypted</span>}
                    </span>
                  </td>
                  <td>{entry.directory ? '—' : formatBytes(entry.size)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!entries.length && (
            <p className="preview-message">
              {search ? 'No matching entries.' : 'This archive is empty.'}
            </p>
          )}
        </div>
        <div className="preview-pagination">
          <span>
            Page {page + 1} of {pages}
          </span>
          <button
            className="icon-button"
            aria-label="Previous archive page"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="icon-button"
            aria-label="Next archive page"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    );
  }
  if (text)
    return (
      <div className="preview-text-view">
        {['markdown', 'table'].includes(info.kind) && (
          <div className="preview-view-tools">
            <button
              className={`preview-mode${!source ? ' selected' : ''}`}
              onClick={() => setSource(false)}
            >
              {info.kind === 'markdown' ? 'Formatted' : 'Table'}
            </button>
            <button
              className={`preview-mode${source ? ' selected' : ''}`}
              onClick={() => setSource(true)}
            >
              Source
            </button>
          </div>
        )}
        {text.truncated && (
          <p className="preview-notice">Showing up to 512 KB. Download to see the full file.</p>
        )}
        {info.kind === 'markdown' && !source ? (
          <article className="preview-markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              skipHtml
              components={{
                img: ({ alt }) => <span className="muted">[Image: {alt || 'external image'}]</span>,
                a: ({ children, href }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {text.text}
            </ReactMarkdown>
          </article>
        ) : info.kind === 'table' && !source ? (
          <PreviewTable
            kind="table"
            url={url}
            text={text.text}
            extension={info.extension}
            truncated={text.truncated}
          />
        ) : (
          <PreviewCode
            text={text.text}
            extension={info.extension}
            id={file.id}
            encoding={text.encoding}
          />
        )}
      </div>
    );
  return <Loading />;
}
function isVisualMedia(file: FileItem) {
  const { kind } = previewType(file.name);
  return kind === 'image' || kind === 'video';
}

export default function FilePreview({
  files: initialFiles,
  initialId,
  listing,
  total: initialTotal,
  onClose,
}: {
  files: FileItem[];
  initialId: string;
  listing: string;
  total: number;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(() => {
    const index = Math.max(
      0,
      initialFiles.findIndex((file) => file.id === initialId),
    );
    return { index, file: initialFiles[index] };
  });
  const { index, file } = current;
  const [mediaGallery] = useState(() => isVisualMedia(file));
  const [total, setTotal] = useState(initialTotal);
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [details, setDetails] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paging = useRef<AbortController | null>(null);
  const lastPage = useRef<{ offset: number; files: FileItem[] } | null>(null);
  type SwipeStart = { id: number; x: number; y: number };
  const imageSwipe = useRef<SwipeStart | null>(null);
  const mediaSwipe = useRef<SwipeStart | null>(null);
  const canNavigate =
    total > initialFiles.length ||
    initialFiles.some((item) => item.id !== file.id && (!mediaGallery || isVisualMedia(item)));
  useEffect(() => {
    const dialog = ref.current!;
    const trigger = window.document.activeElement as HTMLElement | null;
    const overflow = window.document.body.style.overflow;
    const scroll = { top: window.scrollY, left: window.scrollX };
    dialog.showModal();
    window.document.body.style.overflow = 'hidden';
    return () => {
      paging.current?.abort();
      paging.current = null;
      window.document.body.style.overflow = overflow;
      dialog.close();
      trigger?.focus({ preventScroll: true });
      window.scrollTo({ ...scroll, behavior: 'instant' });
    };
  }, []);
  const canGoBack = mediaGallery ? canNavigate : index > 0;
  const canGoForward = mediaGallery ? canNavigate : index + 1 < total;

  async function navigate(direction: -1 | 1) {
    if (paging.current || !(direction < 0 ? canGoBack : canGoForward)) return;
    const controller = new AbortController();
    paging.current = controller;
    setError('');
    let count = total;
    let position = index;
    try {
      for (let checked = 1; checked < count; checked++) {
        position += direction;
        if (!mediaGallery && (position < 0 || position >= count)) return;
        position = (position + count) % count;
        let candidate = initialFiles[position];
        if (!candidate) {
          const offset = Math.floor(position / FILE_PAGE_SIZE) * FILE_PAGE_SIZE;
          if (lastPage.current?.offset !== offset) {
            setBusy(true);
            const response = await readJson<{ files: FileItem[]; total: number }>(
              `/api/files?${listing}&offset=${offset}`,
              controller.signal,
            );
            if (controller.signal.aborted) return;
            count = response.total;
            setTotal(count);
            lastPage.current = { offset, files: response.files };
            if (position >= count) {
              // The listing shrank while preview was open. Retry from its boundary.
              if (!mediaGallery) return;
              position = direction < 0 ? count : -1;
              checked--;
              continue;
            }
          }
          candidate = lastPage.current.files[position - offset];
        }
        if (candidate && candidate.id !== file.id && (!mediaGallery || isVisualMedia(candidate))) {
          setCurrent({ index: position, file: candidate });
          return;
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      if (!controller.signal.aborted) {
        paging.current = null;
        setBusy(false);
      }
    }
  }
  function navigateFromSwipe(start: SwipeStart, x: number, y: number) {
    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) >= Math.abs(dy) * 1.5) void navigate(dx < 0 ? -1 : 1);
  }
  function startImageSwipe(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'touch') return;
    imageSwipe.current = null;
    const target = event.target as Element;
    if (
      !event.isPrimary ||
      !mediaGallery ||
      !target.closest('.pro-image-canvas') ||
      target.closest('[data-image-panning]')
    )
      return;
    // The image captures this pointer for pinch and pan; use that same event stream for swipes.
    imageSwipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function finishImageSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = imageSwipe.current;
    if (!start || start.id !== event.pointerId) return;
    imageSwipe.current = null;
    navigateFromSwipe(start, event.clientX, event.clientY);
  }
  function startMediaSwipe(event: TouchEvent<HTMLDivElement>) {
    mediaSwipe.current = null;
    if (!mediaGallery || event.touches.length !== 1) return;
    const target = event.target as Element;
    if (
      !target.closest('.pro-media-stage, .preview-message, .preview-fallback') ||
      target.closest('.pro-image-canvas, button, a, input, select')
    )
      return;
    const touch = event.touches[0];
    const video = target.closest('video');
    // Native controls are retargeted to the video element in some browsers.
    if (video && touch.clientY >= video.getBoundingClientRect().bottom - 54) return;
    mediaSwipe.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
  }
  function finishMediaSwipe(event: TouchEvent<HTMLDivElement>) {
    const start = mediaSwipe.current;
    mediaSwipe.current = null;
    if (!start || event.touches.length) return;
    const touch = Array.from(event.changedTouches).find(
      ({ identifier }) => identifier === start.id,
    );
    if (touch) navigateFromSwipe(start, touch.clientX, touch.clientY);
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        ['INPUT', 'TEXTAREA', 'SELECT', 'AUDIO', 'VIDEO'].includes(target?.tagName) ||
        target?.closest('[role="region"], .cm-editor, .preview-view-tools')
      )
        return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        void navigate(-1);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        void navigate(1);
      }
    };
    const dialog = ref.current!;
    dialog.addEventListener('keydown', key);
    return () => dialog.removeEventListener('keydown', key);
  });
  return (
    <dialog
      className={`preview-dialog${expanded ? ' expanded' : ''}`}
      ref={ref}
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="preview-shell">
        <header className="preview-header">
          <div className="preview-title">
            <FileText size={21} />
            <div>
              <h2 id={title} title={file.name}>
                {file.name}
              </h2>
              <span>
                {formatBytes(file.size)} · {index + 1} of {total} files
              </span>
            </div>
          </div>
          <div className="preview-header-actions">
            <Link
              className="icon-button"
              href={'/assistant?file=' + file.id}
              aria-label="Ask assistant about this file"
              onClick={onClose}
            >
              <FileText size={18} />
            </Link>
            <button
              className="icon-button"
              aria-label="File details"
              aria-pressed={details}
              onClick={() => setDetails(!details)}
            >
              <Info size={18} />
            </button>
            <button
              className="icon-button"
              aria-label={expanded ? 'Restore preview size' : 'Expand preview'}
              aria-pressed={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <Maximize size={18} />
            </button>
            <a className="button secondary" href={`/api/files/${file.id}/download`}>
              <ArrowDownToLine size={17} />
              <span>Download</span>
            </a>
            <button className="icon-button" aria-label="Close preview" onClick={onClose} autoFocus>
              <X size={22} />
            </button>
          </div>
        </header>
        <div className="preview-navigation">
          <button
            className="button secondary"
            aria-label="Previous file"
            disabled={busy || !canGoBack}
            onClick={() => void navigate(-1)}
          >
            <ChevronLeft size={18} />
            Previous
          </button>
          <span className="small muted" role="status">
            {error ||
              (busy ? 'Loading files…' : mediaGallery ? 'Photos & videos' : 'Files in this view')}
          </span>
          <button
            className="button secondary"
            aria-label="Next file"
            disabled={busy || !canGoForward}
            onClick={() => void navigate(1)}
          >
            Next
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="preview-workspace">
          <div
            className="preview-body"
            onPointerDown={startImageSwipe}
            onPointerUp={finishImageSwipe}
            onPointerCancel={() => {
              imageSwipe.current = null;
            }}
            onTouchStart={startMediaSwipe}
            onTouchEnd={finishMediaSwipe}
            onTouchCancel={() => {
              mediaSwipe.current = null;
            }}
          >
            <PreviewBody key={file.id} file={file} />
          </div>
          {details && (
            <aside className="preview-info" aria-label="File details">
              <h3>File details</h3>
              <p className="preview-full-name">{file.name}</p>
              <FileDetails file={file} />
              {file.location && <p>Location: {file.location}</p>}
              <p className="small muted">SHA-256</p>
              <code className="preview-checksum">{file.checksum}</code>
            </aside>
          )}
        </div>
      </div>
    </dialog>
  );
}
