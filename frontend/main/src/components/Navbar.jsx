import { useEffect, useState } from 'react';
import { Menu, X, Sun, Moon } from './Icons';
import KryadhaLogo from './KryadhaLogo';
import { NAV_LINKS } from '../data/siteData';

export default function Navbar({ activeSection, onOpenKryos, totalMembers, theme, onToggleTheme }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && mobileOpen) setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  return (
    <header className={`kry-navbar ${scrolled ? 'scrolled' : ''}`}>
      <div className="container-max kry-nav-inner">
        <a href="#home" className="kry-brand" aria-label="KRYADHA R&D LABS Home">
          <div className="kry-logo-box" style={{ overflow: 'hidden', padding: 0 }}>
            <KryadhaLogo size="100%" rounded="0" />
          </div>
          <div>
            <div className="kry-brand-title">
              KRYADHA <span className="kry-brand-rd">R&amp;D LABS</span>
            </div>
            <div className="kry-brand-sub">Research • Develop • Industrial AI</div>
          </div>
        </a>

        <nav className="kry-desktop-nav" aria-label="Primary navigation">
          {NAV_LINKS.map((item) => {
            const isActive = activeSection === item.id;
            const displayLabel = item.id === 'team' ? `Team (${totalMembers})` : item.label;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`kry-nav-link ${isActive ? 'active' : ''}`}
              >
                <span>{displayLabel}</span>
              </a>
            );
          })}
        </nav>

        <div className="kry-nav-actions">
          <button
            type="button"
            onClick={onToggleTheme}
            className="kry-theme-btn"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'dark mode'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <a href="#contact" className="btn-silver kry-nav-cta-desktop">
            Start Project
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="kry-hamburger"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="kry-mobile-drawer drawer-drop">
          <div className="kry-mobile-grid">
            {NAV_LINKS.map((item, idx) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setMobileOpen(false)}
                className={`kry-mobile-link ${activeSection === item.id ? 'active' : ''}`}
              >
                0{idx}. {item.id === 'team' ? `Team (${totalMembers})` : item.label}
              </a>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', paddingTop: '0.65rem', borderTop: '1px solid var(--glass-border)' }}>
            <a
              href="#contact"
              onClick={() => setMobileOpen(false)}
              className="btn-silver"
              style={{ flex: 1, padding: '0.72rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase' }}
            >
              Start a Project →
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenKryos();
              }}
              className="btn-grey"
              style={{ padding: '0.72rem 1rem', fontSize: '0.75rem' }}
            >
              K.R.Y.O.S.
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
