import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  Tag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { PriceGroup, ReceiptItem } from '../types';
import { aggregatePriceGroups, formatMoney } from '../lib/receiptUtils';

interface PricesTabProps {
  items: Required<ReceiptItem>[];
  loading: boolean;
  configured: boolean;
  onRefresh: () => Promise<void>;
  onGoSettings: () => void;
}

const Sparkline: React.FC<{ values: number[] }> = ({ values }) => {
  if (values.length < 2) return null;
  const w = 88;
  const h = 28;
  const pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="sparkline" aria-hidden="true">
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={points} />
    </svg>
  );
};

export const PricesTab: React.FC<PricesTabProps> = ({
  items,
  loading,
  configured,
  onRefresh,
  onGoSettings,
}) => {
  const [query, setQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const groups = useMemo(() => aggregatePriceGroups(items), [items]);

  const currencies = useMemo(() => {
    const set = new Set(groups.map((g) => g.currency));
    return Array.from(set).sort();
  }, [groups]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups.filter((g) => {
      if (currencyFilter !== 'ALL' && g.currency !== currencyFilter) return false;
      if (!q) return true;
      if (g.normalizedName.toLowerCase().includes(q)) return true;
      if (g.category.toLowerCase().includes(q)) return true;
      return g.observations.some(
        (obs) =>
          obs.rawName.toLowerCase().includes(q) || obs.store.toLowerCase().includes(q)
      );
    });
  }, [groups, query, currencyFilter]);

  if (!configured) {
    return (
      <div className="card setup-banner">
        <div>
          <h3>No Google Sheet connected</h3>
          <p className="muted">Connect your Google Sheet in Settings to search item price history.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onGoSettings}>
          Open Settings
        </button>
      </div>
    );
  }

  return (
    <div className="tab-stack">
      <div className="prices-top-row">
        <div className="search-bar grow">
          <Search size={17} className="search-icon" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Lookup item price (e.g. milk, eggs, olive oil)…"
          />
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void onRefresh()}
          disabled={loading}
          aria-label="Refresh prices"
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
        </button>
      </div>

      {currencies.length > 1 && (
        <div className="chip-row">
          <button
            type="button"
            className={`chip ${currencyFilter === 'ALL' ? 'chip-active' : ''}`}
            onClick={() => setCurrencyFilter('ALL')}
          >
            All Currencies
          </button>
          {currencies.map((cur) => (
            <button
              key={cur}
              type="button"
              className={`chip ${currencyFilter === cur ? 'chip-active' : ''}`}
              onClick={() => setCurrencyFilter(cur)}
            >
              {cur}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <Tag size={24} className="muted-icon" />
          <p className="muted">
            {loading
              ? 'Loading item prices…'
              : groups.length === 0
                ? 'Scan a few bills to build your personal item price tracker.'
                : 'No tracked items match your search.'}
          </p>
        </div>
      ) : (
        <div className="list-stack">
          {filtered.map((group: PriceGroup) => {
            const isExpanded = expandedKey === group.key;
            const delta =
              group.previousPrice !== null
                ? group.latestPrice - group.previousPrice
                : null;
            const deltaPct =
              delta !== null && group.previousPrice && group.previousPrice > 0
                ? Math.round((delta / group.previousPrice) * 100)
                : null;

            return (
              <div key={group.key} className="card price-card">
                <button
                  type="button"
                  className="price-card-toggle"
                  onClick={() => setExpandedKey(isExpanded ? null : group.key)}
                >
                  <div className="price-card-main">
                    <div className="price-title-row">
                      <strong>{group.normalizedName}</strong>
                      <span className="pill-cat">
                        {group.count}× · /{group.unit}
                      </span>
                    </div>
                    <div className="price-stats-row">
                      <span className="stat-lowest">
                        Lowest: <strong>{formatMoney(group.minPrice, group.currency)}</strong> @{' '}
                        {group.lowestStore}
                      </span>
                      <span className="muted-xs">
                        Avg {formatMoney(group.avgPrice, group.currency)} · High{' '}
                        {formatMoney(group.maxPrice, group.currency)}
                      </span>
                    </div>
                  </div>

                  <div className="price-card-right">
                    <div className="latest-price-box">
                      <strong className="receipt-amount">
                        {formatMoney(group.latestPrice, group.currency)}
                      </strong>
                      {deltaPct !== null && deltaPct !== 0 && (
                        <span
                          className={`trend-pill ${deltaPct > 0 ? 'trend-up' : 'trend-down'}`}
                        >
                          {deltaPct > 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                          {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                        </span>
                      )}
                    </div>
                    <div className="spark-row">
                      <Sparkline values={group.observations.map((o) => o.unitPrice)} />
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="price-history-list">
                    <div className="saved-items-title">
                      Price History (newest first)
                    </div>
                    {[...group.observations].reverse().map((obs, idx) => (
                      <div key={`${obs.receiptId}-${idx}`} className="line-item-row">
                        <div className="line-item-main">
                          <div className="line-item-name">
                            {obs.store} <span className="muted-xs">· {obs.date}</span>
                          </div>
                          <div className="line-item-raw">{obs.rawName}</div>
                        </div>
                        <div className="line-item-price">
                          <strong>
                            {formatMoney(obs.unitPrice, group.currency)}/{obs.unit}
                          </strong>
                          <span className="muted-xs">
                            {obs.qty} {obs.unit} = {formatMoney(obs.lineTotal, group.currency)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
