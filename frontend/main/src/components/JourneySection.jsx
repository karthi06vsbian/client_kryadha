import { Lightbulb, Search, Cpu, Wrench, CheckCircle2, Shield, Rocket } from './Icons';
import { useReveal } from '../hooks/useReveal';
import { CLIENT_JOURNEY_STEPS } from '../data/siteData';

const ICON_MAP = {
  lightbulb: Lightbulb,
  search: Search,
  cpu: Cpu,
  wrench: Wrench,
  check: CheckCircle2,
  shield: Shield,
  rocket: Rocket,
};

export default function JourneySection() {
  const [sectionRef, visible] = useReveal(0.08);

  return (
    <section id="journey" ref={sectionRef} className="kry-section container-max">
      <div className={`kry-section-header reveal-block ${visible ? 'is-visible' : ''}`}>
        <div className="badge-shimmer kry-section-badge">06 // CLIENT JOURNEY</div>
        <h2 className="kry-section-title">
          Your Idea. <span className="silver-gradient-text">Our Expertise.</span>
        </h2>
      </div>

      <div className="kry-grid-7">
        {CLIENT_JOURNEY_STEPS.map((item, idx) => {
          const IconComponent = ICON_MAP[item.iconKey] || Lightbulb;
          return (
            <div
              key={item.step}
              className={`ios-glass ios-glass-hover reveal-block ${visible ? 'is-visible' : ''} ${item.featured ? 'ios-glass-featured' : ''}`}
              style={{
                padding: '1.25rem 0.9rem',
                textAlign: 'center',
                transitionDelay: `${idx * 45}ms`,
                borderColor: item.highlight ? 'rgba(34, 211, 238, 0.42)' : undefined,
              }}
            >
              <div
                className="font-mono"
                style={{
                  fontSize: '0.64rem',
                  fontWeight: 700,
                  display: 'inline-block',
                  padding: item.featured ? '0.18rem 0.5rem' : 0,
                  borderRadius: '0.35rem',
                  background: item.featured ? 'linear-gradient(135deg, var(--accent-gold-light), var(--accent-gold))' : 'transparent',
                  color: item.featured ? '#06080f' : item.highlight ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                }}
              >
                {item.step}
              </div>

              <div
                style={{
                  width: 42,
                  height: 42,
                  margin: '0.8rem auto',
                  borderRadius: '0.85rem',
                  background: item.featured ? 'var(--accent-gold-soft)' : 'var(--accent-cyan-soft)',
                  border: `1px solid ${item.featured ? 'rgba(245,158,11,0.38)' : 'rgba(34,211,238,0.28)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: item.featured ? 'var(--accent-gold-light)' : 'var(--accent-cyan)',
                }}
              >
                <IconComponent size={20} />
              </div>

              <div className="font-display" style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                {item.title}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
                {item.sub}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
