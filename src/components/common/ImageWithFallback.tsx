import {useState} from 'react';
import {Layers} from 'lucide-react';

interface ImageWithFallbackProps {
  src?: string;
  alt: string;
  fallbackTitle: string;
  fallbackSubtitle?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function ImageWithFallback({
  src,
  alt,
  fallbackTitle,
  fallbackSubtitle,
  className = '',
  loading = 'eager',
}: ImageWithFallbackProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-start justify-end bg-gradient-to-br from-obsidian via-charcoal to-graphite p-6 text-warm-white ${className}`}
      >
        <div className="mb-auto flex h-10 w-10 items-center justify-center rounded-lg border border-gold/40 bg-obsidian/70">
          <Layers className="h-5 w-5 text-gold" aria-hidden="true" />
        </div>
        {fallbackSubtitle && (
          <p className="text-xs font-medium text-soft-grey">
            {fallbackSubtitle}
          </p>
        )}
        <p className="mt-1 font-display text-lg font-semibold text-warm-white">
          {fallbackTitle}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
