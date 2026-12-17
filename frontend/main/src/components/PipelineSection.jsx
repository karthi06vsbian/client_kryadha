import { useReveal } from '../hooks/useReveal';
import { PIPELINE_STAGES } from '../data/siteData';

export default function PipelineSection() {
  const [sectionRef, visible] = useReveal(0.08);

  return (
    <section id="about" ref={sectionRef} className="kry-section container-max">
      <div className="kry-two-col-asymmetric">
        <div
          className={`reveal-block ${visible ? 'is-visible' : ''}`}
          style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
        >
          <div className="badge-shimmer kry-section-badge" style={{ alignSelf: 'flex-start', marginBottom: 0 }}>
            01 // COMPLETE 8-STAGE PIPELINE
          </div>
          <h2 className="kry-section-title" style={{ textAlign: 'left' }}>
            Where <span className="silver-gradient-text">Ideas</span>
            <br />
            Scale to Industry.
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.96rem', lineHeight: 1.7 }}>
            Founded by <strong style={{ color: 'var(--text-primary)' }}>L. Muthu Kannan</strong> (Founder &amp; CIO),{' '}
            <strong style={{ color: 'var(--accent-cyan)' }}>KRYADHA R&amp;D LABS</strong> upgrades innovative ideas into
            industrial-standard real-time projects through an 8-stage engineering and IPR/PCT intellectual
            property pipeline.
          </p>
          <div className="ios-glass" style={{ padding: '1.35rem', borderLeft: '4px solid var(--accent-gold)' }}>
            <div className="font-mono" style={{ fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--accent-gold-light)', marginBottom: '0.4rem', fontWeight: 700 }}>
              SECURITY SUPPORT OF INNOVATION
            </div>
            <p className="font-display" style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.45 }}>
              &ldquo;You bring the raw concept. KRYADHA R&amp;D engineers, protects (IPR &amp; PCT), and
              commercializes it into industrial reality.&rdquo;
            </p>
          </div>
        </div>

        <div className="kry-pipeline-grid">
          {PIPELINE_STAGES.map((stage, idx) => (
            <div
              key={stage.step}
              className={`ios-glass ios-glass-hover reveal-block ${visible ? 'is-visible' : ''} ${stage.featured ? 'ios-glass-featured' : ''}`}
              style={{
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                transitionDelay: `${idx * 45}ms`,
                borderColor: stage.highlight ? 'var(--glass-border)' : undefined,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
                <span
                  style={{
                    padding: '0.2rem 0.5rem',
                    borderRadius: '0.35rem',
                    fontWeight: 700,
                    background: stage.featured
                      ? 'linear-gradient(135deg, var(--accent-gold-light), var(--accent-gold))'
                      : stage.highlight
                      ? 'var(--accent-cyan)'
                      : 'var(--surface-pill)',
                    color: stage.featured || stage.highlight ? 'var(--bg-black)' : 'var(--accent-cyan)',
                    border: stage.featured || stage.highlight ? 'none' : '1px solid var(--glass-border)',
                  }}
                >
                  STAGE {stage.step}{stage.badgeNote ? ` • ${stage.badgeNote}` : ''}
                </span>
                <span style={{ color: stage.featured ? 'var(--accent-gold-light)' : 'var(--text-muted)' }}>{stage.tag}</span>
              </div>
              <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {stage.title}
              </h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                {stage.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
