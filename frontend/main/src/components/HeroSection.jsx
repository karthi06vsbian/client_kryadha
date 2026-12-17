import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ShieldCheck, Cpu, Sparkles } from './Icons';
import KryadhaLogo from './KryadhaLogo';
import { PIPELINE_STAGES } from '../data/siteData';

function AnimatedCounter({ target, suffix = '' }) {
  const ref = useRef(null);
  const [val, setVal] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let started = false;

    const runCount = () => {
      if (started) return;
      started = true;
      const duration = 700;
      const startTime = performance.now();
      const tick = (now) => {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setVal(Math.round(eased * target));
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    if (typeof IntersectionObserver === 'undefined') {
      runCount();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          runCount();
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target]);

  return (
    <span ref={ref}>
      {val}
      {suffix}
    </span>
  );
}

export default function HeroSection({ onOpenKryos, totalMembers, patentCount }) {
  const [activeStageIdx, setActiveStageIdx] = useState(5);
  const activeStage = PIPELINE_STAGES[activeStageIdx];

  return (
    <section id="home" className="kry-hero container-max">
      <div className="kry-hero-center">
        {/* Compact Industrial Telemetry HUD with Official Square Emblem */}
        <div className="ios-glass kry-hero-hud hero-enter">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: '0.9rem',
                border: '1px solid rgba(34, 211, 238, 0.38)',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <KryadhaLogo size="100%" rounded="0" />
            </div>
            <div>
              <div className="font-mono" style={{ fontSize: '0.66rem', color: 'var(--accent-cyan)', letterSpacing: '0.1em', fontWeight: 700 }}>
                ● LAB TELEMETRY ONLINE
              </div>
              <div className="font-display" style={{ fontSize: '1.06rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                KRYADHA R&amp;D LABS
              </div>
              <div className="font-mono" style={{ fontSize: '0.66rem', color: 'var(--text-secondary)' }}>
                Kalakad HQ • VSB R&amp;D Hub, Coimbatore
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.5rem',
              justifyContent: 'center',
            }}
          >
            <span className="badge-shimmer" style={{ padding: '0.35rem 0.65rem', borderRadius: '0.5rem', fontSize: '0.68rem', fontFamily: 'var(--font-mono)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Cpu size={13} style={{ color: 'var(--accent-cyan)' }} /> Hardware &amp; Industrial AI
            </span>
            <span className="badge-shimmer" style={{ padding: '0.35rem 0.65rem', borderRadius: '0.5rem', fontSize: '0.68rem', fontFamily: 'var(--font-mono)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <ShieldCheck size={13} style={{ color: 'var(--accent-gold)' }} /> IPR &amp; PCT Protection
            </span>
          </div>

          <div className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--text-primary)', textAlign: 'right' }}>
            <div style={{ color: 'var(--accent-gold)', fontSize: '0.62rem', fontWeight: 700 }}>ACTIVE ARCHIVE</div>
            <div style={{ fontWeight: 700 }}>{patentCount} IPO Patents · TRIDENT</div>
          </div>
        </div>

        {/* Pill Badge */}
        <div
          className="ios-pill-badge hero-enter hero-d1"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.5rem 1.15rem',
            borderRadius: '9999px',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.68rem',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: 'var(--text-primary)',
          }}
        >
          <span style={{ position: 'relative', width: 8, height: 8, display: 'inline-flex' }}>
            <span className="animate-ping-dot" style={{ position: 'absolute', inset: 0, borderRadius: '9999px', background: 'var(--accent-gold)' }} />
            <span style={{ width: 8, height: 8, borderRadius: '9999px', background: 'var(--accent-cyan)' }} />
          </span>
          <span>RESEARCH &amp; DEVELOPMENT • INNOVATIVE PROCESS • PATENT SUPPORT (IPR &amp; PCT)</span>
        </div>

        {/* Headline */}
        <h1 className="kry-hero-title hero-enter hero-d2">
          From <span className="silver-gradient-text">Creation</span> To{' '}
          <span className="silver-gradient-text">Ownership.</span>
        </h1>

        {/* Core Mission */}
        <div className="hero-enter hero-d3" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
          <p className="kry-hero-mission">
            We Upgrade Your Innovative Ideas Into Industrial-Standard Real-Time Projects
          </p>
          <p className="kry-hero-sub">
            From research and development through field execution, patent protection (
            <strong style={{ color: 'var(--accent-gold-light)' }}>IPR &amp; PCT</strong>), industrial strategy, and B2B commercialization.
          </p>
        </div>

        {/* CTA Buttons */}
        <div className="kry-hero-actions hero-enter hero-d4">
          <a
            href="#contact"
            className="btn-silver"
            style={{ padding: '0.95rem 1.8rem', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}
          >
            <span>Start Your Project</span>
            <ArrowRight size={16} />
          </a>
          <button
            type="button"
            onClick={onOpenKryos}
            className="btn-grey"
            style={{ padding: '0.95rem 1.7rem', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}
          >
            <Sparkles size={15} style={{ color: 'var(--accent-cyan)' }} />
            <span>Ask K.R.Y.O.S. AI</span>
          </button>
        </div>

        {/* Interactive 8-Stage Pipeline Strip */}
        <div className="hero-enter hero-d5" style={{ width: '100%' }}>
          <div className="kry-pipeline-strip" role="tablist" aria-label="Interactive 8-Stage Pipeline Preview">
            {PIPELINE_STAGES.map((stage, idx) => {
              const isSelected = activeStageIdx === idx;
              return (
                <div key={stage.step} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveStageIdx(idx)}
                    className={`kry-stage-pill ${stage.featured ? 'edge' : ''} ${isSelected ? 'active' : ''}`}
                  >
                    {stage.short}
                  </button>
                  {idx < PIPELINE_STAGES.length - 1 && (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>→</span>
                  )}
                </div>
              );
            })}
          </div>
          <div
            className="font-mono"
            style={{
              marginTop: '0.55rem',
              fontSize: '0.74rem',
              color: 'var(--text-secondary)',
              minHeight: '1.4rem',
            }}
          >
            <strong style={{ color: 'var(--accent-cyan)' }}>STAGE {activeStage.step} ({activeStage.title}):</strong>{' '}
            {activeStage.desc}
          </div>
        </div>

        {/* Metrics */}
        <div className="kry-metrics-grid hero-enter hero-d6">
          <div className="ios-glass ios-glass-hover kry-metric-card">
            <div className="kry-metric-val" style={{ color: 'var(--accent-cyan)' }}>
              <AnimatedCounter target={totalMembers} />
            </div>
            <div className="kry-metric-label">Specialists Across 7 Divisions</div>
          </div>
          <div className="ios-glass ios-glass-hover kry-metric-card">
            <div className="kry-metric-val silver-gradient-text">
              <AnimatedCounter target={patentCount} suffix="+" />
            </div>
            <div className="kry-metric-label">Published IPO Patents</div>
          </div>
          <div className="ios-glass ios-glass-hover kry-metric-card">
            <div className="kry-metric-val" style={{ color: 'var(--accent-gold-light)' }}>
              <AnimatedCounter target={8} /> Stages
            </div>
            <div className="kry-metric-label">Industrial Pipeline</div>
          </div>
          <div className="ios-glass ios-glass-hover kry-metric-card">
            <div className="kry-metric-val silver-gradient-text">IPR &amp; PCT</div>
            <div className="kry-metric-label">Security Support</div>
          </div>
        </div>
      </div>
    </section>
  );
}
