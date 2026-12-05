import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  LocateFixed,
  RefreshCw,
  X,
} from 'lucide-react';
import { formatLatLon } from '../data/worldMap';
import type { PuzzlePieceData } from '../types/puzzle';
import {
  fetchCountryWikipedia,
  getWikipediaFallbackUrl,
  type CountryWikiInfo,
} from '../utils/wikipedia';

interface CountryInfoPanelProps {
  piece: PuzzlePieceData;
  centerCoord: { lat: number; lon: number } | null;
  onLocateOnMap: (pieceId: string) => void;
  onClose: () => void;
}

export const CountryInfoPanel: React.FC<CountryInfoPanelProps> = ({
  piece,
  centerCoord,
  onLocateOnMap,
  onClose,
}) => {
  const [fetchState, setFetchState] = useState<{
    key: string;
    info: CountryWikiInfo | null;
    error: string | null;
  }>({ key: '', info: null, error: null });
  const [retryToken, setRetryToken] = useState(0);
  const [failedThumbUrl, setFailedThumbUrl] = useState<string | null>(null);
  const [loadedThumbUrl, setLoadedThumbUrl] = useState<string | null>(null);

  const requestKey = `${piece.id}:${retryToken}`;

  useEffect(() => {
    const controller = new AbortController();

    fetchCountryWikipedia(piece, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setFetchState({ key: requestKey, info: res, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if ((err as Error)?.name === 'AbortError') return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : '获取维基百科内容失败，请稍后重试。';
        setFetchState({ key: requestKey, info: null, error: msg });
      });

    return () => {
      controller.abort();
    };
  }, [piece, requestKey]);

  const isMatched = fetchState.key === requestKey;
  const status: 'loading' | 'ready' | 'error' = !isMatched
    ? 'loading'
    : fetchState.error
      ? 'error'
      : 'ready';
  const info = isMatched ? fetchState.info : null;
  const errorMsg = isMatched ? (fetchState.error ?? '') : '';
  const imgFailed = Boolean(info?.thumbnailUrl && failedThumbUrl === info.thumbnailUrl);
  const imgLoaded = Boolean(info?.thumbnailUrl && loadedThumbUrl === info.thumbnailUrl);

  const coordText = centerCoord ? formatLatLon(centerCoord.lat, centerCoord.lon) : null;
  const externalUrl = info?.pageUrl ?? getWikipediaFallbackUrl(piece);

  return (
    <aside className="country-info-panel" aria-label={`${piece.nameZh} 国家介绍`}>
      {/* Header */}
      <div className="info-panel-header">
        <div className="info-panel-title-block">
          <div className="info-placed-pill">
            <CheckCircle2 size={13} />
            <span>已还原</span>
          </div>
          <h2 className="info-country-zh">{piece.nameZh}</h2>
          <p className="info-country-en">{piece.nameEn}</p>
        </div>

        <div className="info-header-actions">
          <button
            type="button"
            className="info-action-btn"
            onClick={() => onLocateOnMap(piece.id)}
            title="在地图上居中定位"
            aria-label="在地图上居中定位"
          >
            <LocateFixed size={16} />
          </button>
          <button
            type="button"
            className="info-action-btn"
            onClick={onClose}
            title="关闭国家介绍 (Esc)"
            aria-label="关闭国家介绍"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Meta Strip (Wiki short description + Geo Center Coordinates) */}
      <div className="info-meta-strip">
        {coordText && (
          <span className="info-meta-chip">
            <Compass size={13} />
            {coordText.latText}, {coordText.lonText}
          </span>
        )}
        {info?.description && (
          <span className="info-meta-chip is-desc">{info.description}</span>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="info-panel-body">
        {status === 'loading' && (
          <div className="wiki-loading-state" aria-busy="true">
            <div className="wiki-skeleton-media" />
            <div className="wiki-skeleton-line w-85" />
            <div className="wiki-skeleton-line w-100" />
            <div className="wiki-skeleton-line w-92" />
            <div className="wiki-skeleton-line w-70" />
            <div className="wiki-skeleton-gap" />
            <div className="wiki-skeleton-line w-95" />
            <div className="wiki-skeleton-line w-100" />
            <div className="wiki-skeleton-line w-80" />
            <p className="wiki-loading-hint">正在从维基百科抓取「{piece.nameZh}」介绍...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="wiki-error-state">
            <BookOpen size={30} className="wiki-error-icon" />
            <p className="wiki-error-title">暂时无法加载维基百科简介</p>
            <p className="wiki-error-desc">{errorMsg}</p>
            <button
              type="button"
              className="wiki-retry-btn"
              onClick={() => setRetryToken((t) => t + 1)}
            >
              <RefreshCw size={14} />
              重新抓取
            </button>
          </div>
        )}

        {status === 'ready' && info && (
          <article className="wiki-article">
            {info.thumbnailUrl && !imgFailed && (
              <div className={`wiki-hero-media ${imgLoaded ? 'is-loaded' : 'is-pending'}`}>
                <img
                  src={info.thumbnailUrl}
                  alt={info.title}
                  className="wiki-hero-img"
                  referrerPolicy="no-referrer"
                  onLoad={() => setLoadedThumbUrl(info.thumbnailUrl ?? null)}
                  onError={() => setFailedThumbUrl(info.thumbnailUrl ?? null)}
                />
              </div>
            )}

            <div className="wiki-section-heading">
              <BookOpen size={14} />
              <span>维基百科简介 · {info.title}</span>
              {info.sourceLang === 'en' && (
                <span className="wiki-lang-tag">EN</span>
              )}
            </div>

            <div className="wiki-paragraphs">
              {info.paragraphs.map((para, idx) => (
                <p key={idx} className="wiki-paragraph">
                  {para}
                </p>
              ))}
            </div>
          </article>
        )}
      </div>

      {/* Footer */}
      <div className="info-panel-footer">
        <span className="info-source-note">来源：维基百科 (CC BY-SA)</span>
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="wiki-external-link"
        >
          <span>完整词条</span>
          <ExternalLink size={13} />
        </a>
      </div>
    </aside>
  );
};
