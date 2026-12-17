import { useMemo, useState } from 'react';
import { Search, Crown, Pause } from './Icons';
import { useReveal } from '../hooks/useReveal';
import { TEAM_DIVISIONS } from '../data/siteData';


const DIVISION_ACCENTS = {
  client: { border: 'rgba(56, 189, 248, 0.35)', text: 'var(--accent-cyan)', bg: 'var(--accent-cyan-soft)' },
  hardware: { border: 'rgba(245, 158, 11, 0.4)', text: 'var(--accent-gold-light)', bg: 'var(--accent-gold-soft)' },
  software: { border: 'rgba(52, 211, 153, 0.38)', text: 'var(--accent-emerald)', bg: 'rgba(52, 211, 153, 0.12)' },
  mechanical: { border: 'rgba(251, 146, 60, 0.4)', text: '#fb923c', bg: 'rgba(251, 146, 60, 0.12)' },
  commercial: { border: 'rgba(167, 139, 250, 0.4)', text: '#a78bfa', bg: 'rgba(167, 139, 250, 0.12)' },
  media: { border: 'rgba(244, 114, 182, 0.38)', text: '#f472b6', bg: 'rgba(244, 114, 182, 0.12)' },
};

function Leader({ member, founder, index }) {
  const [ref, visible] = useReveal();
  return (
    <article
      ref={ref}
      className={`leader reveal-block ${visible ? 'is-visible' : ''} ${founder ? 'leader-founder' : ''}`}
      style={{ '--delay': `${index * 65}ms` }}
    >
      <div className="leader-mark font-display" aria-hidden="true">{member.initials}</div>
      <div className="leader-copy">
        <span className="font-mono">{member.tag}</span>
        <h4 className="font-display">{member.name}</h4>
        <p>{member.role}</p>
      </div>
    </article>
  );
}

function MemberCard({ member, divisionId, divisionLabel, compact = false }) {
  const accent = DIVISION_ACCENTS[divisionId] || {
    border: 'var(--glass-border)',
    text: 'var(--accent-cyan)',
    bg: 'var(--accent-cyan-soft)',
  };

  return (
    <div
      className="ios-glass ios-glass-hover"
      style={{
        padding: compact ? '0.95rem 1.05rem' : '1.05rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.85rem',
        width: compact ? '272px' : undefined,
        flexShrink: compact ? 0 : undefined,
        borderColor: accent.border,
      }}
    >
      <div
        className="font-display"
        style={{
          width: 44,
          height: 44,
          borderRadius: '0.75rem',
          background: accent.bg,
          color: accent.text,
          border: `1px solid ${accent.border}`,
          fontWeight: 700,
          fontSize: '0.74rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {member.initials}
      </div>

      <div style={{ minWidth: 0, flex: 1 }}>
        <h4
          className="font-display"
          style={{
            fontWeight: 700,
            fontSize: '0.88rem',
            color: 'var(--text-primary)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {member.name}
        </h4>
        <div
          style={{
            fontSize: '0.73rem',
            color: 'var(--text-secondary)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {member.role}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.32rem', flexWrap: 'wrap' }}>
          <span
            className="font-mono"
            style={{
              display: 'inline-block',
              padding: '0.14rem 0.46rem',
              borderRadius: '0.35rem',
              background: accent.bg,
              border: `1px solid ${accent.border}`,
              fontSize: '0.6rem',
              fontWeight: 600,
              color: accent.text,
            }}
          >
            {member.tag}
          </span>
          {divisionLabel && (
            <span
              className="font-mono"
              style={{
                fontSize: '0.58rem',
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
              }}
            >
              {divisionLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TeamSection({ totalMembers }) {
  const [sectionRef, visible] = useReveal();
  const [activeDept, setActiveDept] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const leadershipDivision = useMemo(
    () => TEAM_DIVISIONS.find((d) => d.id === 'leadership'),
    []
  );

  const otherDivisions = useMemo(
    () => TEAM_DIVISIONS.filter((d) => d.id !== 'leadership'),
    []
  );

  const otherFlatMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const targetDivs =
      activeDept === 'all'
        ? otherDivisions
        : activeDept === 'leadership'
        ? []
        : otherDivisions.filter((d) => d.id === activeDept);

    return targetDivs.flatMap((div) =>
      div.members
        .filter(
          (m) =>
            !q ||
            m.name.toLowerCase().includes(q) ||
            m.role.toLowerCase().includes(q) ||
            m.tag.toLowerCase().includes(q) ||
            div.shortLabel.toLowerCase().includes(q)
        )
        .map((member) => ({
          ...member,
          divisionId: div.id,
          divisionLabel: div.shortLabel,
        }))
    );
  }, [activeDept, searchQuery, otherDivisions]);

  const filteredLeaders = useMemo(() => {
    if (!leadershipDivision) return [];
    if (activeDept !== 'all' && activeDept !== 'leadership') return [];
    const q = searchQuery.trim().toLowerCase();
    return leadershipDivision.members.filter(
      (m) =>
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        m.tag.toLowerCase().includes(q)
    );
  }, [leadershipDivision, activeDept, searchQuery]);

  const streamTrackItems = useMemo(() => {
    if (otherFlatMembers.length === 0) return [];
    let base = [...otherFlatMembers];
    while (base.length < 8) {
      base = [...base, ...otherFlatMembers];
    }
    return base;
  }, [otherFlatMembers]);

  return (
    <section id="team" className="kry-section container-max">
      <div ref={sectionRef} className={`kry-section-header reveal-block ${visible ? 'is-visible' : ''}`} style={{ marginBottom: '2.25rem' }}>
        <div className="badge-shimmer kry-section-badge">
          07 // OUR {totalMembers}-MEMBER ORGANIZATION
        </div>
        <h2 className="kry-section-title">
          The People Behind <span className="silver-gradient-text">The Innovation.</span>
        </h2>
      </div>

      {filteredLeaders.length > 0 && (
        <div className="leadership">
          <h3 className="font-display"><Crown size={19} /> Core Team</h3>
          <div className="kry-team-core-grid">
            {filteredLeaders.map((member, index) => (
              <Leader
                key={member.name}
                member={member}
                founder={member === leadershipDivision.members[0]}
                index={index}
              />
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar & Search */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.4rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', flex: '1 1 560px', minWidth: 0 }}>
          <button
            type="button"
            onClick={() => setActiveDept('all')}
            className={`kry-tab-btn ${activeDept === 'all' ? 'active' : ''}`}
          >
            {activeDept === 'all' && <span className="kry-tab-pill-bg" />}
            <span>ALL DIVISIONS ({totalMembers})</span>
          </button>

          {TEAM_DIVISIONS.map((div) => {
            const isActive = activeDept === div.id;
            return (
              <button
                key={div.id}
                type="button"
                onClick={() => setActiveDept(div.id)}
                className={`kry-tab-btn ${isActive ? 'active' : ''}`}
              >
                {isActive && <span className="kry-tab-pill-bg" />}
                <span>
                  {div.shortLabel} ({div.members.length})
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ position: 'relative' }}>
          <Search
            size={14}
            style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find member or role..."
            className="kry-input font-mono"
            style={{ paddingLeft: '2rem', fontSize: '0.72rem', width: '215px' }}
            aria-label="Search team members"
          />
        </div>
      </div>

      {/* Single-Line Moving Stream for All Other Divisions */}
      {activeDept !== 'leadership' && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              borderBottom: '1px solid var(--glass-border)',
              paddingBottom: '0.6rem',
              marginBottom: '1.1rem',
            }}
          >
            <h3 className="font-display" style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Multidisciplinary Engineering &amp; Operations Stream ({otherFlatMembers.length})
            </h3>
            <span
              className="font-mono"
              style={{
                fontSize: '0.66rem',
                color: 'var(--accent-cyan)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Pause size={11} />
              LIVE SINGLE-LINE STREAM • HOVER TO PAUSE
            </span>
          </div>

          {streamTrackItems.length === 0 ? (
            <div
              className="ios-glass font-mono"
              style={{ padding: '2rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}
            >
              No team members matched &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="marquee-wrapper" style={{ padding: '0.45rem 0' }}>
              <div className="team-marquee-track">
                <div style={{ display: 'flex', gap: '0.9rem', paddingRight: '0.9rem' }}>
                  {streamTrackItems.map((m, i) => (
                    <MemberCard
                      key={`a-${m.divisionId}-${m.name}-${i}`}
                      member={m}
                      divisionId={m.divisionId}
                      divisionLabel={m.divisionLabel}
                      compact
                    />
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '0.9rem', paddingRight: '0.9rem' }} aria-hidden="true">
                  {streamTrackItems.map((m, i) => (
                    <MemberCard
                      key={`b-${m.divisionId}-${m.name}-${i}`}
                      member={m}
                      divisionId={m.divisionId}
                      divisionLabel={m.divisionLabel}
                      compact
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
