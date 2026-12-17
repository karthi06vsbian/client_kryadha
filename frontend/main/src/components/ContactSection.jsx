import { useEffect, useState } from 'react';
import { Mail, Phone, MapPin, Sparkles, CheckCircle2, Send } from './Icons';
import { useReveal } from '../hooks/useReveal';

export default function ContactSection({ presetSignal, onSubmitInquiry }) {
  const [sectionRef, visible] = useReveal(0.08);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    company: '',
    projectType: 'Full Process Support (Idea to Patent & Commercialization)',
    projectStage: 'Idea Analysis Stage',
    budget: 'Under ₹50,000',
    ideaDesc: '',
    outcome: '',
  });
  const [errors, setErrors] = useState({});
  const [submittedRecord, setSubmittedRecord] = useState(null);

  const applyTemplate = () => {
    setFormData((prev) => ({
      ...prev,
      projectType: 'Full Process Support (Idea to Patent & Commercialization)',
      projectStage: 'Idea Analysis Stage',
      ideaDesc:
        'Requesting Full Process Support from KRYADHA R&D LABS: Idea Analysis, Research & Development, Innovative Process (Hardware/AI Prototype), Execution, Patent Support (IPR & PCT), Industrial Strategy, and Industrial Commercialization.',
      outcome: 'Full Process Support, Industrial Support, Commercialization Support & IPR/PCT Protection',
    }));
    setErrors((prev) => ({ ...prev, ideaDesc: undefined }));
  };

  useEffect(() => {
    if (presetSignal > 0) {
      applyTemplate();
    }
  }, [presetSignal]);

  const handleChange = (field) => (e) => {
    setFormData((prev) => ({ ...prev, [field]: e.target.value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!formData.fullName.trim()) nextErrors.fullName = 'Full name is required.';
    if (!formData.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      nextErrors.email = 'Valid email address is required.';
    }
    if (!formData.ideaDesc.trim()) nextErrors.ideaDesc = 'Please describe your concept or requirement.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const newRecord = onSubmitInquiry(formData);
    setSubmittedRecord(newRecord);
    setFormData((prev) => ({ ...prev, fullName: '', email: '', phone: '', company: '', ideaDesc: '', outcome: '' }));
  };

  return (
    <section id="contact" ref={sectionRef} className="kry-section container-max">
      <div className="kry-two-col-asymmetric">
        <div
          className={`reveal-block ${visible ? 'is-visible' : ''}`}
          style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
        >
          <div className="badge-shimmer kry-section-badge" style={{ alignSelf: 'flex-start', marginBottom: 0 }}>
            08 // PROJECT INQUIRY
          </div>
          <h2 className="kry-section-title" style={{ textAlign: 'left' }}>
            Have an Idea?
            <br />
            <span className="silver-gradient-text">Let&apos;s Build It.</span>
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', lineHeight: 1.7 }}>
            Request <strong style={{ color: 'var(--accent-cyan)' }}>Full Process Support</strong>,{' '}
            <strong style={{ color: 'var(--accent-gold-light)' }}>Industrial Support</strong>, or{' '}
            <strong style={{ color: 'var(--text-primary)' }}>Commercialization Support</strong>. Submissions are saved to our
            Live R&amp;D Vault and ready for command dispatch.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingTop: '0.3rem' }}>
            <div className="ios-glass" style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
              <div style={{ width: 38, height: 38, borderRadius: '0.75rem', background: 'var(--accent-cyan-soft)', border: '1px solid rgba(34,211,238,0.32)', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Mail size={17} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="font-mono" style={{ fontSize: '0.62rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  Official Email
                </div>
                <a href="mailto:muthukannan813@gmail.com" style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}>
                  muthukannan813@gmail.com
                </a>
              </div>
            </div>

            <div className="ios-glass" style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
              <div style={{ width: 38, height: 38, borderRadius: '0.75rem', background: 'var(--accent-gold-soft)', border: '1px solid rgba(245,158,11,0.35)', color: 'var(--accent-gold-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Phone size={17} />
              </div>
              <div>
                <div className="font-mono" style={{ fontSize: '0.62rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  Direct Phone
                </div>
                <a href="tel:+917550340292" style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}>
                  +91 75503 40292
                </a>
              </div>
            </div>

            <div className="ios-glass" style={{ padding: '1rem', display: 'flex', alignItems: 'flex-start', gap: '0.9rem' }}>
              <div style={{ width: 38, height: 38, borderRadius: '0.75rem', background: 'var(--accent-cyan-soft)', border: '1px solid rgba(34,211,238,0.32)', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <MapPin size={17} />
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <div className="font-mono" style={{ fontSize: '0.62rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  HQ &amp; R&amp;D Operations
                </div>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>HQ:</strong> 11B, V.R.Puram, Kalakad, Tirunelveli - 627501
                </div>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>R&amp;D Hub:</strong> VSB Technical Campus, Coimbatore - 642109
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className={`reveal-block ${visible ? 'is-visible' : ''}`} style={{ transitionDelay: '70ms' }}>
          <form
            onSubmit={handleSubmit}
            noValidate
            className="ios-glass"
            style={{
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              borderColor: 'rgba(34, 211, 238, 0.28)',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                borderBottom: '1px solid var(--glass-border)',
                paddingBottom: '0.75rem',
              }}
            >
              <span className="font-mono" style={{ fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent-cyan)', fontWeight: 700 }}>
                CONFIDENTIAL R&amp;D INQUIRY
              </span>
              <button
                type="button"
                onClick={applyTemplate}
                className="btn-grey"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.68rem', borderRadius: '0.55rem' }}
              >
                <Sparkles size={12} />
                <span>Auto-Fill Full Process Support</span>
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="fullName">
                  Full Name *
                </label>
                <input
                  id="fullName"
                  type="text"
                  value={formData.fullName}
                  onChange={handleChange('fullName')}
                  placeholder="Your full name"
                  className={`kry-input ${errors.fullName ? 'kry-input-error' : ''}`}
                />
                {errors.fullName && (
                  <p className="font-mono" style={{ fontSize: '0.66rem', color: '#ef4444', marginTop: '0.25rem' }}>
                    {errors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="email">
                  Email Address *
                </label>
                <input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange('email')}
                  placeholder="your@email.com"
                  className={`kry-input ${errors.email ? 'kry-input-error' : ''}`}
                />
                {errors.email && (
                  <p className="font-mono" style={{ fontSize: '0.66rem', color: '#ef4444', marginTop: '0.25rem' }}>
                    {errors.email}
                  </p>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="phone">
                  Phone Number
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange('phone')}
                  placeholder="+91 00000 00000"
                  className="kry-input"
                />
              </div>

              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="company">
                  Organization / Institution
                </label>
                <input
                  id="company"
                  type="text"
                  value={formData.company}
                  onChange={handleChange('company')}
                  placeholder="Company, Startup, or College"
                  className="kry-input"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.9rem' }}>
              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="projectType">
                  Support Type *
                </label>
                <select id="projectType" value={formData.projectType} onChange={handleChange('projectType')} className="kry-input">
                  <option value="Full Process Support (Idea to Patent & Commercialization)">Full Process Support</option>
                  <option value="Industrial Support & Tie-Up">Industrial Support</option>
                  <option value="Commercialization Support">Commercialization Support</option>
                  <option value="Patent Support (IPR & PCT)">Patent Support (IPR &amp; PCT)</option>
                  <option value="Industrial AI & Hardware R&D">Industrial AI &amp; Hardware</option>
                </select>
              </div>

              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="projectStage">
                  Current Stage
                </label>
                <select id="projectStage" value={formData.projectStage} onChange={handleChange('projectStage')} className="kry-input">
                  <option value="Idea Analysis Stage">Idea Analysis</option>
                  <option value="Research & Feasibility">Research Phase</option>
                  <option value="Innovative Process / Prototype">Prototype Stage</option>
                  <option value="Ready for Patent (IPR & PCT)">Ready for Patent</option>
                  <option value="Ready for Commercialization">Commercialization</option>
                </select>
              </div>

              <div>
                <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="budget">
                  Budget Range
                </label>
                <select id="budget" value={formData.budget} onChange={handleChange('budget')} className="kry-input">
                  <option value="Under ₹50,000">Under ₹50,000</option>
                  <option value="₹50,000 – ₹2,00,000">₹50,000 – ₹2,00,000</option>
                  <option value="₹2,00,000 – ₹5,00,000">₹2,00,000 – ₹5,00,000</option>
                  <option value="₹5,00,000+">₹5,00,000+</option>
                  <option value="Prefer to Discuss">Prefer to Discuss</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="ideaDesc">
                Project Concept &amp; Support Requirements *
              </label>
              <textarea
                id="ideaDesc"
                rows={3}
                value={formData.ideaDesc}
                onChange={handleChange('ideaDesc')}
                placeholder="Full process support, industrial support, commercialization support, IPR & PCT patent assistance..."
                className={`kry-input ${errors.ideaDesc ? 'kry-input-error' : ''}`}
              />
              {errors.ideaDesc && (
                <p className="font-mono" style={{ fontSize: '0.66rem', color: '#ef4444', marginTop: '0.25rem' }}>
                  {errors.ideaDesc}
                </p>
              )}
            </div>

            <div>
              <label className="font-mono" style={{ display: 'block', fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.35rem' }} htmlFor="outcome">
                Expected Outcome
              </label>
              <input
                id="outcome"
                type="text"
                value={formData.outcome}
                onChange={handleChange('outcome')}
                placeholder="Full Process Support, Industrial Support, Commercialization Support"
                className="kry-input"
              />
            </div>

            <button
              type="submit"
              className="btn-silver"
              style={{ width: '100%', padding: '0.9rem 1.25rem', fontSize: '0.76rem', textTransform: 'uppercase', letterSpacing: '0.1em' }}
            >
              <Send size={14} />
              <span>Save to IP Vault &amp; Prepare Dispatch</span>
            </button>

            {submittedRecord && (
              <div
                className="font-mono modal-pop"
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: '0.75rem',
                  background: 'rgba(52, 211, 153, 0.12)',
                  border: '1px solid rgba(52, 211, 153, 0.38)',
                  fontSize: '0.72rem',
                  color: 'var(--accent-emerald)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <CheckCircle2 size={15} />
                  Logged to Live IP Vault ({submittedRecord.id})!
                </span>
                <a
                  href={`mailto:muthukannan813@gmail.com?subject=${encodeURIComponent(
                    `[KRYADHA R&D Inquiry] ${submittedRecord.categoryLabel}`
                  )}&body=${encodeURIComponent(
                    `${submittedRecord.inventors}\n${submittedRecord.scope}\n\n${submittedRecord.abstract}`
                  )}`}
                  style={{ color: 'var(--text-primary)', textDecoration: 'underline', fontWeight: 700 }}
                >
                  Open Mail Client ↗
                </a>
              </div>
            )}

            <p className="font-mono" style={{ fontSize: '0.68rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              * Protected under KRYADHA Security Support of Innovation &amp; IP Non-Disclosure.
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}
