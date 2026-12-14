import {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Maximize2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {apiUrl} from '../../config/apiBase';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfDocumentViewerProps {
  pdfUrl?: string | null;
  pdfBytes?: Uint8Array | null;
  downloadUrl?: string | null;
  fileName?: string;
  title?: string;
  maxHeightClass?: string;
  onLoaded?: (pageCount: number) => void;
  onError?: (message: string) => void;
}

export function PdfDocumentViewer({
  pdfUrl,
  pdfBytes,
  downloadUrl,
  fileName = 'quotation.pdf',
  title = 'Quotation PDF Document',
  maxHeightClass = 'max-h-[68vh]',
  onLoaded,
  onError,
}: PdfDocumentViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [fitWidth, setFitWidth] = useState(true);
  const [containerWidth, setContainerWidth] = useState(680);
  const [isLoading, setIsLoading] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [docReadyVersion, setDocReadyVersion] = useState(0);

  // Measure container width for responsive Fit Width rendering
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const next = Math.max(280, el.clientWidth - 32);
      setContainerWidth(next);
    };
    updateWidth();
    const obs = new ResizeObserver(updateWidth);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Load PDF document from local Uint8Array bytes or authenticated URL
  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();

    const cleanupDoc = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      if (loadingTaskRef.current) {
        try {
          await loadingTaskRef.current.destroy();
        } catch {
          // ignore
        }
        loadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
    };

    const load = async () => {
      await cleanupDoc();
      setNumPages(0);
      setPageNumber(1);
      setError(null);

      if (!pdfBytes && !pdfUrl) {
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        let data: Uint8Array;
        if (pdfBytes) {
          // Pass a copy because PDF.js transfers the buffer to its worker
          data = pdfBytes.slice();
        } else {
          const response = await fetch(apiUrl(pdfUrl!), {
            credentials: 'include',
            cache: 'no-store',
            signal: abortController.signal,
          });
          if (!response.ok) {
            let errMsg = `Unable to load PDF (${response.status}).`;
            try {
              const json = (await response.json()) as {error?: string};
              if (json?.error) errMsg = json.error;
            } catch {
              // ignore non-JSON body
            }
            throw new Error(errMsg);
          }
          const arrayBuffer = await response.arrayBuffer();
          data = new Uint8Array(arrayBuffer);
        }

        if (cancelled) return;

        if (
          data.length < 5 ||
          String.fromCharCode(data[0], data[1], data[2], data[3], data[4]) !==
            '%PDF-'
        ) {
          throw new Error(
            'The document returned by the server is not a valid PDF.'
          );
        }

        const loadingTask = pdfjsLib.getDocument({data});
        loadingTaskRef.current = loadingTask;
        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        pdfDocRef.current = loadedDoc;
        setNumPages(loadedDoc.numPages);
        setPageNumber(1);
        setDocReadyVersion((v) => v + 1);
        onLoaded?.(loadedDoc.numPages);
      } catch (err) {
        if (cancelled || abortController.signal.aborted) return;
        const msg =
          err instanceof Error ? err.message : 'Failed to render PDF preview.';
        setError(msg);
        onError?.(msg);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      abortController.abort();
      void cleanupDoc();
    };
  }, [pdfUrl, pdfBytes, reloadTick, onLoaded, onError]);

  // Render active page onto HiDPI canvas
  const renderPage = useCallback(async () => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0) return;

    const targetPage = Math.min(Math.max(1, pageNumber), numPages);
    if (renderTaskRef.current) {
      try {
        renderTaskRef.current.cancel();
      } catch {
        // ignore
      }
      renderTaskRef.current = null;
    }

    setIsRendering(true);
    try {
      const page = await doc.getPage(targetPage);
      const baseViewport = page.getViewport({scale: 1});
      const effectiveScale = fitWidth
        ? Math.min(2.4, Math.max(0.5, containerWidth / baseViewport.width))
        : scale;

      const viewport = page.getViewport({scale: effectiveScale});
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      const renderTask = page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      });
      renderTaskRef.current = renderTask;
      await renderTask.promise;
      if (renderTaskRef.current === renderTask) {
        renderTaskRef.current = null;
      }
    } catch (err) {
      const name = (err as {name?: string})?.name;
      if (name !== 'RenderingCancelledException') {
        const msg =
          err instanceof Error ? err.message : 'Unable to render PDF page.';
        setError(msg);
      }
    } finally {
      setIsRendering(false);
    }
  }, [numPages, pageNumber, fitWidth, containerWidth, scale]);

  useEffect(() => {
    if (docReadyVersion > 0 && numPages > 0) {
      void renderPage();
    }
  }, [docReadyVersion, numPages, renderPage]);

  const handleZoomOut = () => {
    const base = fitWidth ? 1.0 : scale;
    setFitWidth(false);
    setScale(Math.max(0.6, Number((base - 0.15).toFixed(2))));
  };

  const handleZoomIn = () => {
    const base = fitWidth ? 1.0 : scale;
    setFitWidth(false);
    setScale(Math.min(2.4, Number((base + 0.15).toFixed(2))));
  };

  const handleLocalDownload = () => {
    if (!pdfBytes) return;
    const blob = new Blob([pdfBytes.slice()], {type: 'application/pdf'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const displayPercent = fitWidth
    ? 'Fit'
    : `${Math.round(scale * 100)}%`;

  return (
    <div className="overflow-hidden rounded-xl border border-border-grey bg-obsidian">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-grey bg-charcoal px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
          <span className="truncate text-xs font-semibold text-warm-white">
            {fileName || title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Page Navigation */}
          <div className="flex items-center gap-1 rounded-lg border border-border-grey bg-obsidian px-1.5 py-1">
            <button
              type="button"
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              disabled={pageNumber <= 1 || isLoading}
              aria-label="Previous PDF page"
              className="rounded p-1 text-soft-grey hover:bg-charcoal hover:text-warm-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="px-1.5 font-mono text-[11px] text-warm-white tabular-nums">
              {numPages > 0 ? `Page ${pageNumber} / ${numPages}` : '—'}
            </span>
            <button
              type="button"
              onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
              disabled={pageNumber >= numPages || isLoading}
              aria-label="Next PDF page"
              className="rounded p-1 text-soft-grey hover:bg-charcoal hover:text-warm-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 rounded-lg border border-border-grey bg-obsidian px-1.5 py-1">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={numPages === 0}
              aria-label="Zoom out PDF"
              className="rounded p-1 text-soft-grey hover:bg-charcoal hover:text-warm-white disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="min-w-[38px] text-center font-mono text-[11px] text-soft-grey tabular-nums">
              {displayPercent}
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={numPages === 0}
              aria-label="Zoom in PDF"
              className="rounded p-1 text-soft-grey hover:bg-charcoal hover:text-warm-white disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setFitWidth(true)}
              disabled={numPages === 0 || fitWidth}
              title="Fit page width"
              aria-label="Fit PDF to container width"
              className="rounded px-1.5 py-0.5 font-mono text-[10px] text-soft-grey hover:bg-charcoal hover:text-gold disabled:opacity-40 cursor-pointer"
            >
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          {/* Download Action */}
          {downloadUrl ? (
            <a
              href={apiUrl(downloadUrl)}
              target="_blank"
              rel="noopener noreferrer"
              download={fileName}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-gold px-3 py-1 text-xs font-semibold text-obsidian hover:bg-gold-champagne"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </a>
          ) : pdfBytes ? (
            <button
              type="button"
              onClick={handleLocalDownload}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-gold px-3 py-1 text-xs font-semibold text-obsidian hover:bg-gold-champagne cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        className={`relative overflow-auto bg-[#171817] p-4 ${maxHeightClass}`}
      >
        {isLoading && (
          <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 text-center">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-gold border-t-transparent" />
            <p className="font-mono text-xs text-soft-grey">
              Loading Quotation PDF...
            </p>
          </div>
        )}

        {!isLoading && error && (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-lg border border-red-400/40 bg-red-950/40 p-6 text-center">
            <AlertCircle className="h-6 w-6 text-red-200" aria-hidden="true" />
            <p className="max-w-md text-xs text-red-100">{error}</p>
            {pdfUrl && (
              <button
                type="button"
                onClick={() => setReloadTick((t) => t + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-grey bg-obsidian px-3 py-1.5 text-xs font-semibold text-warm-white hover:border-gold cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {!isLoading && !error && numPages === 0 && (
          <div className="flex min-h-[220px] items-center justify-center text-xs text-soft-grey">
            No PDF document selected.
          </div>
        )}

        {!isLoading && !error && numPages > 0 && (
          <div className="relative flex justify-center">
            <canvas
              ref={canvasRef}
              className="rounded border border-border-grey/60 bg-white shadow-2xl"
            />
            {isRendering && (
              <span className="absolute top-2 right-2 rounded bg-obsidian/80 px-2 py-0.5 font-mono text-[10px] text-gold">
                Rendering...
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
