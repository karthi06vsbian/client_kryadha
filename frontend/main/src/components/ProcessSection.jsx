import { useReveal } from '../hooks/useReveal';
import { PROCESS_STEPS } from '../data/siteData';

export default function ProcessSection() {
  const [sectionRef, visible] = useReveal(0.08);

  return (
    <section id="process" ref={sectionRef} className="kry-section container-max">
      <div className={`kry-section-header reveal-block ${visible ? 'is-visible' : ''}`}>
        <div className="badge-shimmer kry-section-badge">03 // OUR PROCESS</div>
        <h2 className="kry-section-title">
          From <span className="silver-gradient-text">Analysis</span> to{' '}
          <span className="silver-gradient-text">Commercialization.</span>
        </h2>
      </div>

      <div className="kry-grid-7">
        {PROCESS_STEPS.map((step, idx) => (
          <div
            key={step.num}
            className={`ios-glass ios-glass-hover reveal-block ${visible ? 'is-visible' : ''} ${step.featured ? 'ios-glass-featured' : ''}`}
            style={{ padding: '1.25rem', transitionDelay: `${idx * 45}ms` }}
          >
            <span
              className="font-mono"
              style={{
                display: 'inline-block',
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.22rem 0.58rem',
                borderRadius: '0.4rem',
                background: step.featured
                  ? 'linear-gradient(135deg, var(--accent-gold-light), var(--accent-gold))'
                  : 'var(--accent-cyan-soft)',
                color: step.featured ? 'var(--bg-black)' : 'var(--accent-cyan)',
                border: step.featured ? 'none' : '1px solid var(--glass-border)',
              }}
            >
              {step.num}
            </span>
            <h3 className="font-display" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.85rem' }}>
              {step.title}
            </h3>
            <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.45rem', lineHeight: 1.55 }}>
              {step.desc}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
