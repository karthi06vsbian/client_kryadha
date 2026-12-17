import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Navbar from './components/Navbar';
import HeroSection from './components/HeroSection';
import MarqueeTicker from './components/MarqueeTicker';
import {
  DB_STORAGE_KEY,
  DEFAULT_SEED_RECORDS,
  NAV_LINKS,
  CORE_TEAM,
} from './data/siteData';

import PipelineSection from './components/PipelineSection';
import ServicesSection from './components/ServicesSection';
import ProcessSection from './components/ProcessSection';
import TechnologySection from './components/TechnologySection';
import DatabaseSection from './components/DatabaseSection';
import JourneySection from './components/JourneySection';
import TeamSection from './components/TeamSection';
import ContactSection from './components/ContactSection';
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

export default function App() {
  const [records, setRecords] = useState(loadInitialRecords);
  const [dbFilter, setDbFilter] = useState('all');
  const [kryosOpen, setKryosOpen] = useState(false);
  const [presetSignal, setPresetSignal] = useState(0);
  const [activeSection, setActiveSection] = useState('home');
  const [theme, setTheme] = useState('light');

  const totalMembers = CORE_TEAM.length;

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

  useEffect(() => {
    const sectionIds = NAV_LINKS.map((l) => l.id);
    const elements = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: 0 }
    );

    const anchor = document.getElementById(window.location.hash.slice(1));
    if (anchor) anchor.scrollIntoView({ behavior: 'instant' });
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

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
        <TeamSection />
        <ContactSection
          presetSignal={presetSignal}
          onSubmitInquiry={handleSubmitInquiry}
        />
        <MarqueeTicker />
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
