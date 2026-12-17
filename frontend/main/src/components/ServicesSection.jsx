import { useReveal } from '../hooks/useReveal';
import { CORE_PILLARS } from '../data/siteData';

export default function ServicesSection() {
  const [sectionRef, visible] = useReveal(0.08);

  return (
    <section id="services" ref={sectionRef} className="kry-section container-max">
      <div className={`kry-section-header reveal-block ${visible ? 'is-visible' : ''}`}>
        <div className="badge-shimmer kry-section-badge">02 // WHAT WE DO</div>
        <h2 className="kry-section-title">
          End-to-End <span className="silver-gradient-text">Capabilities.</span>
        </h2>
        <p className="kry-section-sub">
          Comprehensive innovation support — from initial concept through{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            development, execution, patent assistance, and industrial tie-up.
          </strong>
        </p>
      </div>

      <div className="kry-grid-3">
        {CORE_PILLARS.map((item, idx) => (
          <div
            key={item.num}
            className={`ios-glass ios-glass-hover reveal-block ${visible ? 'is-visible' : ''} ${item.featured ? 'ios-glass-featured' : ''}`}
            style={{
              padding: '1.55rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              transitionDelay: `${idx * 50}ms`,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  className="font-mono"
                  style={{
                    fontSize: '1.25rem',
                    fontWeight: 700,
                    color: item.solidBadge ? 'var(--accent-gold-light)' : 'var(--accent-cyan)',
                  }}
                >
                  {item.num}
                </span>
                <span
                  className={item.solidBadge ? '' : 'badge-shimmer'}
                  style={{
                    padding: '0.28rem 0.75rem',
                    borderRadius: '9999px',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    background: item.solidBadge
                      ? 'linear-gradient(135deg, var(--accent-gold-light), var(--accent-gold))'
                      : undefined,
                    color: item.solidBadge ? 'var(--bg-black)' : 'var(--accent-cyan)',
                  }}
                >
                  {item.badge}
                </span>
              </div>
              <h3 className="font-display" style={{ fontSize: '1.18rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {item.title}
              </h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                {item.desc}
              </p>
            </div>
            <div
              className="font-mono"
              style={{
                paddingTop: '0.95rem',
                marginTop: '1.1rem',
                borderTop: '1px solid var(--glass-border)',
                fontSize: '0.68rem',
                color: item.featured ? 'var(--accent-gold-light)' : 'var(--accent-cyan)',
                fontWeight: 600,
              }}
            >
              {item.footer}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
