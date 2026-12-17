import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import CircuitCanvas from './components/CircuitCanvas';
import ScrollProgress from './components/ScrollProgress';
import Navbar from './components/Navbar';
import HeroSection from './components/HeroSection';
import MarqueeTicker from './components/MarqueeTicker';
import {
  DB_STORAGE_KEY,
  DEFAULT_SEED_RECORDS,
  NAV_LINKS,
  TEAM_DIVISIONS,
} from './data/siteData';

const PipelineSection = lazy(() => import('./components/PipelineSection'));
const ServicesSection = lazy(() => import('./components/ServicesSection'));
const ProcessSection = lazy(() => import('./components/ProcessSection'));
const TechnologySection = lazy(() => import('./components/TechnologySection'));
const DatabaseSection = lazy(() => import('./components/DatabaseSection'));
const JourneySection = lazy(() => import('./components/JourneySection'));
const TeamSection = lazy(() => import('./components/TeamSection'));
const ContactSection = lazy(() => import('./components/ContactSection'));
const Footer = lazy(() => import('./components/Footer'));
const KryosAssistant = lazy(() => import('./components/KryosAssistant'));

function loadInitialRecords() {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length >= DEFAULT_SEED_RECORDS.length) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SEED_RECORDS;
}

// Mount with the lazy sections so all navigation targets are present.
function SectionTracker({ onChange }) {
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) onChange(entry.target.id);
      }
    }, { rootMargin: '-30% 0px -69% 0px' });

    for (const { id } of NAV_LINKS) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [onChange]);
  return null;
}

export default function App() {
  const [records, setRecords] = useState(loadInitialRecords);
  const [dbFilter, setDbFilter] = useState('all');
  const [kryosOpen, setKryosOpen] = useState(false);
  const [presetSignal, setPresetSignal] = useState(0);
  const [activeSection, setActiveSection] = useState('home');
  const [theme, setTheme] = useState('dark');

  const totalMembers = useMemo(
    () => TEAM_DIVISIONS.reduce((sum, div) => sum + div.members.length, 0),
    []
  );

  const patentCount = useMemo(
    () => records.filter((r) => r.cats.includes('patent')).length,
    [records]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(records));
    } catch {
      // ignore storage errors
    }
  }, [records]);

  const handleNavigateHighlight = useCallback((sectionId) => {
    const el = document.getElementById(sectionId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.remove('ai-dom-highlight');
    void el.offsetWidth;
    el.classList.add('ai-dom-highlight');
    setTimeout(() => el.classList.remove('ai-dom-highlight'), 1900);
  }, []);

  const handleSubmitInquiry = useCallback((form) => {
    const newRecord = {
      id: `INQ-${Date.now()}`,
      cats: ['inquiry'],
      badge: `CLIENT INQUIRY · ${new Date().toLocaleDateString()}`,
      categoryLabel: form.projectType.toUpperCase(),
      tech: form.projectStage,
      name: `${form.company.trim() || form.fullName.trim()} — ${form.projectType.split('(')[0].trim()}`,
      officialTitle: `CLIENT R&D INQUIRY: ${form.projectType}`,
      filed: new Date().toLocaleString(),
      published: `Budget: ${form.budget}`,
      scope: `Outcome: ${form.outcome.trim() || 'Full Process, Industrial & Commercialization Support'}`,
      inventors: `${form.fullName.trim()} (${form.email.trim()} | ${form.phone.trim() || 'N/A'})`,
      abstract: form.ideaDesc.trim(),
    };
    setRecords((prev) => [newRecord, ...prev]);
    return newRecord;
  }, []);

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <CircuitCanvas theme={theme} />
      <div className="ambient-glow-top" aria-hidden="true" />
      <div className="ambient-glow-bottom" aria-hidden="true" />

      <ScrollProgress />
      <Navbar
        activeSection={activeSection}
        onOpenKryos={() => setKryosOpen(true)}
        totalMembers={totalMembers}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main>
        <HeroSection
          onOpenKryos={() => setKryosOpen(true)}
          totalMembers={totalMembers}
          patentCount={patentCount}
        />
        <MarqueeTicker />
        <Suspense fallback={null}>
          <SectionTracker onChange={setActiveSection} />
          <PipelineSection />
          <ServicesSection />
          <ProcessSection />
          <TechnologySection />
          <DatabaseSection
            records={records}
            activeFilter={dbFilter}
            onChangeFilter={setDbFilter}
          />
          <JourneySection />
          <TeamSection totalMembers={totalMembers} />
          <ContactSection
            presetSignal={presetSignal}
            onSubmitInquiry={handleSubmitInquiry}
          />
        </Suspense>
      </main>

      <Suspense fallback={null}>
        <Footer />
        <KryosAssistant
          isOpen={kryosOpen}
          onToggle={() => setKryosOpen((prev) => !prev)}
          onNavigateHighlight={handleNavigateHighlight}
          onFilterPatents={() => setDbFilter('patent')}
          onAutoFillInquiry={() => setPresetSignal((n) => n + 1)}
        />
      </Suspense>
    </div>
  );
}
