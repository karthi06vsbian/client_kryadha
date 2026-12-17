import SensorAssembly from './SensorAssembly';
import { useState } from 'react';
import { ArrowRight, Sparkles } from './Icons';
import { PIPELINE_STAGES } from '../data/siteData';

export default function HeroSection({ onOpenKryos, totalMembers, patentCount }) {
  const [stage, setStage] = useState(PIPELINE_STAGES[5]);
  return (
    <section id="home">
      <div className="assembly-track">
      <div className="showcase">
        <div className="container-max hero-layout">
          <div className="hero-copy">
            <div className="lab-label">Kryadha R&amp;D Labs</div>
            <h1>From Creation<br /><span>to Ownership.</span></h1>
            <p>We upgrade your innovative ideas into industrial-standard real-time projects.</p>
            <div className="hero-links">
              <a href="#contact">Start your project <ArrowRight size={17} /></a>
              <button onClick={onOpenKryos}><Sparkles size={17} /> Ask K.R.Y.O.S. AI</button>
            </div>
          </div>
          <SensorAssembly />
        </div>
        </div>
      </div>
      <div className="lab-stats container-max">
        <a href="#team"><strong>{totalMembers}</strong>Core Team Members</a>
        <a href="#database"><strong>{patentCount}+</strong>Published IPO Patents</a>
        <a href="#about"><strong>{PIPELINE_STAGES.length} Stages</strong>Industrial Pipeline</a>
        <a href="#services"><strong>IPR &amp; PCT</strong>Security Support</a>
      </div>
      <div className="stage-preview container-max">
        <div className="lab-label">Hardware &amp; Industrial AI · IPR &amp; PCT Protection</div>
        <p>From research and development through field execution, patent protection (IPR &amp; PCT), industrial strategy, and B2B commercialization.</p>
        <div className="stage-options">
          {PIPELINE_STAGES.map(item => (
            <button key={item.step} aria-pressed={stage === item} onClick={() => setStage(item)}>
              {item.short}
            </button>
          ))}
        </div>
        <div aria-live="polite"><b>{stage.title}</b> — {stage.desc}</div>
      </div>
    </section>
  );
}
