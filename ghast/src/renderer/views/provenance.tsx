import { useEffect, useState } from 'react';
import { call, onWeb, picture } from '../api';
import './provenance.css';

export interface ProvenanceGarden {
  handle: string;
  name: string;
  slug: string;
  title: string;
  cover: string;
  blockId: string;
  why: string;
  url: string;
  curated?: boolean;
}

export interface ProvenanceRailProps {
  file?: string;
  imageFile?: string;
  link?: string;
  via?: { handle: string; slug: string; id: string };
  title?: string;
  exclude?: string;
  base?: string;
  onOpenGarden?: (handle: string, slug: string) => void;
}

interface ProvenanceResponse {
  count?: number;
  gardens?: ProvenanceGarden[];
}

const SHA256_RE = /^[a-f0-9]{64}$/i;
const SHA256_PREFIX_RE = /^([a-f0-9]{64})(?:\.[a-z0-9]{1,8})?$/i;

function coverSrcOf(cover: string, base?: string): string {
  const raw = (cover || '').trim();
  if (!raw) return '';
  if (SHA256_RE.test(raw)) {
    const cleanBase = (base || '').replace(/\/$/, '');
    return cleanBase ? `${cleanBase}/files/${raw.toLowerCase()}` : picture(raw.toLowerCase());
  }
  if (raw.startsWith('/')) {
    const cleanBase = (base || '').replace(/\/$/, '');
    return cleanBase ? `${cleanBase}${raw}` : raw;
  }
  if (/^https?:\/\//i.test(raw)) return raw;
  return '';
}

function GardenThumb({ cover, base }: { cover: string; base?: string }) {
  const [broken, setBroken] = useState(false);
  const src = broken ? '' : coverSrcOf(cover, base);
  useEffect(() => { setBroken(false); }, [cover, base]);
  return (
    <span className="prov-av" aria-hidden="true">
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
      ) : (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 4.5h4l1.5 1.5H14v6.5H2Z" />
        </svg>
      )}
    </span>
  );
}

/**
 * Shows other public and curated gardens that keep the same image, link, or lineage item.
 * Stays completely absent while loading, offline, or when there are zero matches.
 */
export function ProvenanceRail({
  file,
  imageFile,
  link,
  via,
  title,
  exclude,
  base,
  onOpenGarden,
}: ProvenanceRailProps) {
  const [data, setData] = useState<{ count: number; gardens: ProvenanceGarden[] } | null>(null);
  const viaHandle = via?.handle?.trim() ?? '';
  const viaSlug = via?.slug?.trim() ?? '';
  const viaId = via?.id?.trim() ?? '';

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();

    async function load() {
      let resolvedFile = (file || '').trim().toLowerCase();
      if (!SHA256_RE.test(resolvedFile)) resolvedFile = '';

      if (!resolvedFile && imageFile) {
        const prefix = imageFile.trim().match(SHA256_PREFIX_RE);
        if (prefix) {
          resolvedFile = prefix[1].toLowerCase();
        } else if (typeof call === 'function') {
          try {
            const hashed = await call<string | null>('fileHash', imageFile);
            if (typeof hashed === 'string' && SHA256_RE.test(hashed.trim())) {
              resolvedFile = hashed.trim().toLowerCase();
            }
          } catch {
            // Older host or offline archive without fileHash support; continue with link/via/title.
          }
        }
      }
      if (cancelled) return;

      const cleanLink = (link || '').trim();
      const cleanVia = viaHandle && viaSlug && viaId ? `${viaHandle}/${viaSlug}/${viaId}` : '';
      const cleanTitle = (title || '').trim();
      const cleanExclude = (exclude || '').trim();

      if (!resolvedFile && !cleanLink && !cleanVia && !cleanTitle) {
        setData(null);
        return;
      }

      const params = new URLSearchParams();
      if (resolvedFile) params.set('file', resolvedFile);
      if (cleanLink) params.set('link', cleanLink);
      if (cleanVia) params.set('via', cleanVia);
      if (cleanTitle) params.set('title', cleanTitle);
      if (cleanExclude) params.set('exclude', cleanExclude);
      params.set('limit', '6');

      const queryPath = `/api/provenance?${params.toString()}`;
      const cleanBase = (base || '').replace(/\/$/, '');

      try {
        let body: ProvenanceResponse | null = null;
        if (cleanBase || onWeb) {
          if (typeof fetch !== 'function') {
            setData(null);
            return;
          }
          const res = await fetch(`${cleanBase}${queryPath}`, {
            credentials: cleanBase ? 'omit' : 'same-origin',
            signal: ctrl.signal,
          });
          if (res.ok) body = (await res.json()) as ProvenanceResponse;
        } else if (typeof call === 'function') {
          body = await call<ProvenanceResponse | null>('remote', queryPath);
        }

        if (cancelled || ctrl.signal.aborted) return;
        const gardens = Array.isArray(body?.gardens)
          ? body!.gardens.filter(
              (g): g is ProvenanceGarden =>
                !!g && typeof g === 'object' && typeof g.title === 'string' && typeof g.handle === 'string',
            )
          : [];
        if (!gardens.length) {
          setData(null);
          return;
        }
        const count = typeof body?.count === 'number' && body.count >= gardens.length ? body.count : gardens.length;
        setData({ count, gardens });
      } catch {
        if (!cancelled && !ctrl.signal.aborted) setData(null);
      }
    }

    setData(null);
    void load();

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [file, imageFile, link, viaHandle, viaSlug, viaId, title, exclude, base]);

  if (!data || data.gardens.length === 0) return null;

  const openGarden = (g: ProvenanceGarden) => {
    if (!g.curated && onOpenGarden && g.handle && g.slug) {
      onOpenGarden(g.handle, g.slug);
      return;
    }
    const raw = (g.url || '').trim();
    if (!raw) {
      if (onOpenGarden && g.handle && g.slug) onOpenGarden(g.handle, g.slug);
      return;
    }
    let target = raw;
    if (raw.startsWith('/')) {
      const cleanBase = (base || '').replace(/\/$/, '');
      if (cleanBase && /^https?:\/\//i.test(cleanBase)) {
        target = `${cleanBase}${raw}`;
      } else if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
        target = `${window.location.origin}${raw}`;
      }
    }
    if (/^https?:\/\//i.test(target)) {
      if (typeof call === 'function') {
        call('openExternal', target).catch(() => {
          if (typeof window !== 'undefined') window.open(target, '_blank', 'noopener,noreferrer');
        });
      } else if (typeof window !== 'undefined') {
        window.open(target, '_blank', 'noopener,noreferrer');
      }
    } else if (target.startsWith('/') && typeof window !== 'undefined') {
      window.open(target, '_blank', 'noopener,noreferrer');
    }
  };

  const total = data.count;
  const heading = `Also kept in ${total} ${total === 1 ? 'garden' : 'gardens'}`;

  return (
    <section className="prov-rail" aria-label={heading}>
      <h3 className="f-head prov-head">{heading}</h3>
      <div className="prov-list" role="list">
        {data.gardens.map((g, idx) => {
          const gardenTitle = g.title.trim() || g.slug;
          const handleLabel = g.handle ? `@${g.handle.replace(/^@+/, '')}` : '';
          const whyText = (g.why || '').trim();
          return (
            <button
              key={`${g.handle}/${g.slug}/${g.blockId || idx}`}
              type="button"
              role="listitem"
              className="prov-card"
              onClick={() => openGarden(g)}
              aria-label={handleLabel ? `${gardenTitle} by ${handleLabel}` : gardenTitle}
            >
              <GardenThumb cover={g.cover} base={base} />
              <span className="prov-meta">
                <b className="prov-title">{gardenTitle}</b>
                {handleLabel && <span className="prov-handle">{handleLabel}</span>}
                {whyText && <span className="prov-why">{whyText}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
