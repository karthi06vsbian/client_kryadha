import { MARQUEE_ITEMS } from '../data/siteData';

function TrackBlock() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', paddingRight: '1.5rem' }}>
      {MARQUEE_ITEMS.map((item, idx) => (
        <span key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: '1.5rem' }}>
          <span
            style={{
              color: item.strong
                ? 'var(--accent-gold-light)'
                : item.light
                ? 'var(--accent-cyan)'
                : 'var(--text-secondary)',
              fontWeight: item.strong ? 700 : 500,
              whiteSpace: 'nowrap',
            }}
          >
            {item.text}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>•</span>
        </span>
      ))}
    </div>
  );
}

export default function MarqueeTicker() {
  return (
    <div
      className="marquee-wrapper"
      style={{
        position: 'relative',
        zIndex: 10,
        borderTop: '1px solid var(--glass-border)',
        borderBottom: '1px solid var(--glass-border)',
        background: 'var(--nav-bg-scrolled)',
        padding: '0.8rem 0',
      }}
    >
      <div
        className="marquee-track font-mono"
        style={{ fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase' }}
      >
        <TrackBlock />
        <TrackBlock />
      </div>
    </div>
  );
}
