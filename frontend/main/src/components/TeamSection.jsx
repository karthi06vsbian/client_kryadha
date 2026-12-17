import { useReveal } from '../hooks/useReveal';
import { CORE_TEAM } from '../data/siteData';


export default function TeamSection() {
  const [sectionRef, visible] = useReveal(0.06);

  return (
    <section id="team" ref={sectionRef} className="kry-section container-max">
      <div className={`kry-section-header reveal-block ${visible ? 'is-visible' : ''}`} style={{ marginBottom: '2.25rem' }}>
        <div className="badge-shimmer kry-section-badge">
          07 // CORE TEAM
        </div>
        <h2 className="kry-section-title">
          The People Behind <span className="silver-gradient-text">The Innovation.</span>
        </h2>
      </div>

      <div className={`team-list ${visible ? 'entered' : ''}`}>
        {CORE_TEAM.map(({ initials, name, role }, index) => (
          <article key={name} style={{ '--order': index }}>
            <span aria-hidden="true">{initials}</span>
            <div><h3>{name}</h3><p>{role}</p></div>
          </article>
        ))}
      </div>
    </section>
  );
}
