import { useReveal } from '../hooks/useReveal';
import { STRATEGIC_DOMAINS, TECH_STACK_TAGS } from '../data/siteData';

export default function TechnologySection() {
  const [sectionRef, visible] = useReveal(0.08);

  return (
    <section id="technology" ref={sectionRef} className="kry-section container-max">
      <div className={`kry-section-header reveal-block ${visible ? 'is-visible' : ''}`} style={{ marginBottom: '2.4rem' }}>
        <div className="badge-shimmer kry-section-badge">04 // TECHNOLOGY &amp; EXPERTISE</div>
        <h2 className="kry-section-title">
          Our <span className="silver-gradient-text">Technical</span> Domain.
        </h2>
      </div>

      <div
        className={`reveal-block ${visible ? 'is-visible' : ''}`}
        style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.6rem', marginBottom: '1.5rem' }}
      >
        {STRATEGIC_DOMAINS.map((domain, idx) => (
          <span
            key={domain}
            className="badge-shimmer font-mono"
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '0.75rem',
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              color: idx % 2 === 0 ? 'var(--accent-cyan)' : 'var(--accent-gold-light)',
            }}
          >
            ★ {domain}
          </span>
        ))}
      </div>

      <div
        className={`reveal-block ${visible ? 'is-visible' : ''}`}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '0.5rem',
          maxWidth: '64rem',
          margin: '0 auto',
          transitionDelay: '80ms',
        }}
      >
        {TECH_STACK_TAGS.map((tag) => (
          <span
            key={tag}
            className="font-mono tech-pill-hover"
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: '0.7rem',
              background: 'var(--surface-pill)',
              border: '1px solid var(--glass-border)',
              fontSize: '0.74rem',
              color: 'var(--text-secondary)',
              cursor: 'default',
              transition: 'transform 0.2s ease, border-color 0.2s ease, color 0.2s ease',
            }}
          >
            {tag}
          </span>
        ))}
      </div>
    </section>
  );
}
