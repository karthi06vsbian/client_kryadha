import KryadhaLogo from './KryadhaLogo';

const SOCIALS = [
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/muthukannan' },
  { label: 'Instagram', href: 'https://www.instagram.com/kryadha_rnd_lab' },
  { label: 'Twitter (X)', href: 'https://x.com' },
  { label: 'Unstop', href: 'https://unstop.com', highlight: true },
  { label: 'GitHub', href: 'https://github.com/muthukannan' },
  { label: 'YouTube', href: 'https://youtube.com' },
];

export default function Footer() {
  return (
    <footer
      style={{
        position: 'relative',
        zIndex: 10,
        borderTop: '1px solid var(--glass-border)',
        background: 'var(--bg-dark)',
        padding: '3.5rem 0 5.5rem',
      }}
    >
      <div
        className="container-max"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '2.25rem',
          paddingBottom: '2.5rem',
          borderBottom: '1px solid var(--glass-border)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="kry-logo-box" style={{ width: 42, height: 42, borderRadius: '0.75rem', overflow: 'hidden', padding: 0 }}>
              <KryadhaLogo size="100%" rounded="0" />
            </div>
            <span className="font-display" style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
              KRYADHA <span style={{ color: 'var(--accent-cyan)', fontWeight: 500 }}>R&amp;D LABS</span>
            </span>
          </div>
          <p className="font-mono" style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--accent-gold-light)', fontWeight: 600 }}>
            Research • Develop • Industrial AI
          </p>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', maxWidth: '24rem', lineHeight: 1.65 }}>
            Upgrading innovative ideas into industrial-standard real-time projects — from R&amp;D and execution to IPR &amp; PCT patent protection and commercialization.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', paddingTop: '0.25rem' }}>
            {SOCIALS.map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono"
                style={{
                  padding: '0.38rem 0.7rem',
                  borderRadius: '0.5rem',
                  background: s.highlight
                    ? 'linear-gradient(135deg, var(--accent-gold-light), var(--accent-gold))'
                    : 'var(--surface-pill)',
                  color: s.highlight ? 'var(--bg-black)' : 'var(--text-secondary)',
                  border: '1px solid var(--glass-border)',
                  fontSize: '0.68rem',
                  fontWeight: s.highlight ? 700 : 500,
                  textDecoration: 'none',
                }}
              >
                {s.label} ↗
              </a>
            ))}
          </div>
        </div>

        <div className="font-mono" style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.75rem' }}>
          <div style={{ color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.3rem' }}>
            Core Pillars
          </div>
          <a href="#services" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>01. Idea Analysis</a>
          <a href="#services" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>02. Research &amp; Development</a>
          <a href="#services" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>03. Innovative Process</a>
          <a href="#services" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>04. Patent Support (IPR &amp; PCT)</a>
          <a href="#services" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>05. Industrial Strategy</a>
          <a href="#services" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>06. Industrial Commercialization</a>
        </div>

        <div className="font-mono" style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          <div style={{ color: 'var(--accent-gold-light)', fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.3rem' }}>
            Command Contact
          </div>
          <div>muthukannan813@gmail.com</div>
          <div>+91 75503 40292</div>
          <div>www.kryadha.tech</div>
          <div>Kalakad &amp; Coimbatore, TN</div>
        </div>
      </div>

      <div className="container-max font-mono" style={{ paddingTop: '1.4rem', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
        © 2026 KRYADHA R&amp;D LABS. Founded by L. Muthu Kannan. All Rights Reserved.
      </div>
    </footer>
  );
}
