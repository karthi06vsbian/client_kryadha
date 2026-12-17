import { useEffect, useMemo, useState } from 'react';
import { Download, Search, X, ArrowRight } from './Icons';

export default function DatabaseSection({ records, activeFilter, onChangeFilter }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);

  const inquiryCount = useMemo(
    () => records.filter((r) => r.cats.includes('inquiry')).length,
    [records]
  );

  const patentCount = useMemo(
    () => records.filter((r) => r.cats.includes('patent')).length,
    [records]
  );

  const tridentCount = useMemo(
    () => records.filter((r) => r.cats.includes('trident')).length,
    [records]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((item) => {
      const matchesCat = activeFilter === 'all' || item.cats.includes(activeFilter);
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q) ||
        item.tech.toLowerCase().includes(q) ||
        item.abstract.toLowerCase().includes(q) ||
        item.inventors.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [records, activeFilter, searchQuery]);

  useEffect(() => {
    if (!selectedRecord) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedRecord(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRecord]);

  const handleExportJSON = () => {
    const data = JSON.stringify(records, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'KRYADHA_RnD_Database.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs = [
    { id: 'all', label: `ALL RECORDS (${records.length})` },
    { id: 'patent', label: `IPO PATENTS (${patentCount})` },
    { id: 'trident', label: `MISSION TRIDENT (${tridentCount})` },
    { id: 'prototype', label: 'INDUSTRIAL PROTOTYPES' },
    { id: 'inquiry', label: `CLIENT INQUIRIES (${inquiryCount})` },
  ];

  return (
    <section id="database" className="kry-section container-max">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '1.25rem',
          marginBottom: '1.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div className="badge-shimmer kry-section-badge" style={{ alignSelf: 'flex-start', marginBottom: 0 }}>
            <span style={{ position: 'relative', width: 8, height: 8, display: 'inline-flex' }}>
              <span className="animate-ping-dot" style={{ position: 'absolute', inset: 0, borderRadius: '9999px', background: 'var(--accent-gold)' }} />
              <span style={{ width: 8, height: 8, borderRadius: '9999px', background: 'var(--accent-gold)' }} />
            </span>
            <span>05 // LIVE R&amp;D &amp; PATENT DATABASE VAULT</span>
          </div>
          <h2 className="kry-section-title" style={{ textAlign: 'left' }}>
            Verified IP &amp; Project <span className="silver-gradient-text">Registry.</span>
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              type="text"
              placeholder="Search Patent No, HYDRA, TRIDENT..."
              className="kry-input font-mono"
              style={{ paddingLeft: '2.1rem', fontSize: '0.75rem', minWidth: '250px' }}
              aria-label="Search IP Vault records"
            />
          </div>
          <button
            type="button"
            onClick={handleExportJSON}
            className="btn-grey"
            style={{ padding: '0.68rem 1rem', fontSize: '0.72rem', textTransform: 'uppercase' }}
          >
            <Download size={14} />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.5rem' }}>
        {tabs.map((tab) => {
          const isActive = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeFilter(tab.id)}
              className={`kry-tab-btn ${isActive ? 'active' : ''}`}
            >
              {isActive && <span className="kry-tab-pill-bg" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Cards Grid */}
      <div className="kry-grid-3">
        {filtered.length === 0 ? (
          <div
            className="ios-glass font-mono"
            style={{
              gridColumn: '1 / -1',
              padding: '2rem',
              textAlign: 'center',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
            }}
          >
            No matching records found for your current filter.
          </div>
        ) : (
          filtered.map((item) => (
            <article
              key={item.id}
              onClick={() => setSelectedRecord(item)}
              className="ios-glass ios-glass-hover"
              style={{
                padding: '1.45rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem' }}>
                  <span
                    className="badge-shimmer font-mono"
                    style={{
                      padding: '0.26rem 0.58rem',
                      borderRadius: '0.4rem',
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      color: 'var(--accent-gold-light)',
                    }}
                  >
                    {item.badge}
                  </span>
                  <span className="font-mono" style={{ fontSize: '0.64rem', color: 'var(--accent-cyan)' }}>
                    {item.tech}
                  </span>
                </div>
                <div className="font-mono" style={{ fontSize: '0.64rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', paddingTop: '0.25rem' }}>
                  {item.categoryLabel}
                </div>
                <h3 className="font-display" style={{ fontSize: '1.12rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                  {item.name}
                </h3>
                <p
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.55,
                    display: '-webkit-box',
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {item.abstract}
                </p>
              </div>

              <div
                className="font-mono"
                style={{
                  paddingTop: '0.9rem',
                  marginTop: '1rem',
                  borderTop: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.72rem',
                }}
              >
                <span style={{ color: 'var(--text-muted)' }}>{item.scope.split('·')[0]}</span>
                <span style={{ color: 'var(--accent-cyan)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  Inspect Dossier <ArrowRight size={13} />
                </span>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Dossier Modal */}
      {selectedRecord && (
        <div
          onClick={() => setSelectedRecord(null)}
          className="kry-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dossierModalTitle"
        >
          <div onClick={(e) => e.stopPropagation()} className="ios-glass kry-modal-panel modal-pop">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '1rem',
                borderBottom: '1px solid var(--glass-border)',
                paddingBottom: '0.9rem',
                marginBottom: '1rem',
              }}
            >
              <div>
                <span
                  className="font-mono"
                  style={{
                    display: 'inline-block',
                    padding: '0.24rem 0.6rem',
                    borderRadius: '0.35rem',
                    background: 'linear-gradient(135deg, var(--accent-cyan), var(--accent-gold-light))',
                    color: 'var(--bg-black)',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                  }}
                >
                  {selectedRecord.badge}
                </span>
                <h3 id="dossierModalTitle" className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.6rem', lineHeight: 1.35 }}>
                  {selectedRecord.officialTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="btn-grey"
                style={{ padding: '0.45rem', borderRadius: '0.6rem' }}
                aria-label="Close dossier modal"
              >
                <X size={16} />
              </button>
            </div>

            <div
              className="font-mono"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '0.65rem',
                padding: '0.95rem',
                borderRadius: '0.85rem',
                background: 'var(--surface-input)',
                border: '1px solid var(--glass-border)',
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                marginBottom: '1rem',
              }}
            >
              <div>
                <strong style={{ color: 'var(--accent-cyan)' }}>Date:</strong> {selectedRecord.filed}
              </div>
              <div>
                <strong style={{ color: 'var(--accent-gold-light)' }}>Publication:</strong> {selectedRecord.published}
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Scope:</strong> {selectedRecord.scope}
              </div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <div className="font-mono" style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--accent-cyan)', fontWeight: 700, marginBottom: '0.35rem' }}>
                Official Technical &amp; Patent Abstract:
              </div>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-primary)', lineHeight: 1.65 }}>
                {selectedRecord.abstract}
              </p>
            </div>

            <div
              className="font-mono"
              style={{
                padding: '0.95rem',
                borderRadius: '0.85rem',
                background: 'var(--surface-pill)',
                border: '1px solid var(--glass-border)',
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
              }}
            >
              <strong style={{ color: 'var(--accent-gold-light)' }}>Inventors / Team:</strong> {selectedRecord.inventors}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
