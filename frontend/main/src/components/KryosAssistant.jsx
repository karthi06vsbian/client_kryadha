import { useEffect, useRef, useState } from 'react';
import { Mic, Send, Volume2, VolumeX, X } from './Icons';
import { KRYOS_KNOWLEDGE } from '../data/siteData';

export default function KryosAssistant({
  isOpen,
  onToggle,
  onNavigateHighlight,
  onFilterPatents,
  onAutoFillInquiry,
}) {
  const [lang, setLang] = useState('tanglish');
  const [voiceOn, setVoiceOn] = useState(true);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState(() => [
    { id: 'init', sender: 'ai', text: KRYOS_KNOWLEDGE.greeting.tanglish },
  ]);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onToggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onToggle]);

  const speak = (text, targetLang = lang) => {
    if (!voiceOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/[*`_#•]/g, '');
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = targetLang === 'ta' ? 'ta-IN' : 'en-IN';
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  };

  const pushMessage = (sender, text) => {
    setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, sender, text }]);
  };

  const handleLangChange = (nextLang) => {
    setLang(nextLang);
    const nextGreeting = KRYOS_KNOWLEDGE.greeting[nextLang];
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'init') {
        return [{ id: 'init', sender: 'ai', text: nextGreeting }];
      }
      return [...prev, { id: `${Date.now()}-lang`, sender: 'ai', text: nextGreeting }];
    });
    speak(nextGreeting, nextLang);
  };

  const handleToggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    if (!next && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const triggerIntent = (intent, activeLang = lang) => {
    const reply = KRYOS_KNOWLEDGE[intent]?.[activeLang] || KRYOS_KNOWLEDGE.greeting[activeLang];
    pushMessage('ai', reply);
    speak(reply, activeLang);

    if (intent === 'pipeline') onNavigateHighlight('about');
    else if (intent === 'patents') {
      onFilterPatents();
      onNavigateHighlight('database');
    } else if (intent === 'services') onNavigateHighlight('services');
    else if (intent === 'team') onNavigateHighlight('team');
    else if (intent === 'inquiry') {
      onAutoFillInquiry();
      onNavigateHighlight('contact');
    }
  };

  const processQuery = (rawText) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    pushMessage('user', trimmed);

    let effectiveLang = lang;
    if (/[\u0B80-\u0BFF]/.test(trimmed)) {
      effectiveLang = 'ta';
      setLang('ta');
    }

    const q = trimmed.toLowerCase();
    setTimeout(() => {
      if (q.includes('pipeline') || q.includes('stage') || q.includes('படிநிலை')) {
        triggerIntent('pipeline', effectiveLang);
      } else if (
        q.includes('patent') ||
        q.includes('ipr') ||
        q.includes('pct') ||
        q.includes('hydra') ||
        q.includes('trident') ||
        q.includes('காப்புரிமை')
      ) {
        triggerIntent('patents', effectiveLang);
      } else if (q.includes('service') || q.includes('what we do') || q.includes('industrial') || q.includes('சேவை')) {
        triggerIntent('services', effectiveLang);
      } else if (q.includes('team') || q.includes('member') || q.includes('muthu') || q.includes('founder') || q.includes('குழு')) {
        triggerIntent('team', effectiveLang);
      } else if (q.includes('contact') || q.includes('inquiry') || q.includes('project') || q.includes('start')) {
        triggerIntent('inquiry', effectiveLang);
      } else {
        const customReply =
          effectiveLang === 'ta'
            ? 'உங்கள் கேள்வி புரிந்தது! KRYADHA R&D LABS உங்கள் யோசனையை ஆராய்ச்சி, மாதிரி உருவாக்கம், காப்புரிமை (IPR & PCT) மற்றும் தொழில்துறை வணிகமயமாக்கல் வரை முழுமையாக செயல்படுத்துகிறது.'
            : effectiveLang === 'en'
            ? 'Understood! KRYADHA R&D LABS upgrades innovative ideas into industrial projects with full R&D, patent protection (IPR & PCT), and commercialization.'
            : 'Purinjathu! Namma KRYADHA R&D LABS-la Idea Analysis-la thodangi R&D, Prototype, Patent Support (IPR & PCT), Industrial Strategy, matrum Commercialization varaikum full support tharom!';
        pushMessage('ai', customReply);
        speak(customReply, effectiveLang);
      }
    }, 240);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    const val = input;
    setInput('');
    processQuery(val);
  };

  const handleSpeechInput = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      pushMessage('ai', 'Voice input is supported on Chrome/Edge browsers. Please type your command below!');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript;
      if (transcript) processQuery(transcript);
    };
    rec.start();
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={onToggle}
          className="kryos-fab modal-pop"
          aria-label="Open K.R.Y.O.S. AI Assistant"
        >
          <span style={{ position: 'relative', width: 10, height: 10, display: 'inline-flex' }}>
            <span className="animate-ping-dot" style={{ position: 'absolute', inset: 0, borderRadius: '9999px', background: '#064e3b' }} />
            <span style={{ width: 10, height: 10, borderRadius: '9999px', background: '#059669' }} />
          </span>
          <span>K.R.Y.O.S. AI</span>
          <span className="font-mono" style={{ fontSize: '0.62rem', padding: '0.15rem 0.4rem', borderRadius: '0.35rem', background: '#06080f', color: '#ffffff' }}>
            EN/TA/TG
          </span>
        </button>
      )}

      {isOpen && (
        <aside className="ios-glass kryos-console modal-pop" aria-label="K.R.Y.O.S. AI Console">
          <div
            style={{
              padding: '0.9rem 1rem',
              background: 'var(--bg-elevated)',
              borderBottom: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
              <div
                className="font-display"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '0.7rem',
                  background: 'linear-gradient(135deg, var(--accent-cyan), var(--accent-gold-light))',
                  color: '#06080f',
                  fontWeight: 800,
                  fontSize: '0.72rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                KRY
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="font-display" style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span>K.R.Y.O.S. NEURAL CORE</span>
                  <span className="animate-pulse-dot" style={{ width: 8, height: 8, borderRadius: '9999px', background: 'var(--accent-emerald)' }} />
                </div>
                <div className="font-mono" style={{ fontSize: '0.62rem', color: 'var(--text-secondary)' }}>
                  Omniscient System • Vault + Voice + Nav
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <button
                type="button"
                onClick={handleToggleVoice}
                className="btn-grey"
                style={{ padding: '0.32rem 0.55rem', fontSize: '0.65rem', borderRadius: '0.5rem' }}
                title="Toggle Speech Synthesis"
              >
                {voiceOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span>{voiceOn ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={onToggle}
                className="btn-grey"
                style={{ padding: '0.35rem', borderRadius: '0.5rem' }}
                aria-label="Close K.R.Y.O.S. Console"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div
            style={{
              padding: '0.5rem 0.9rem',
              background: 'var(--bg-black)',
              borderBottom: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}
          >
            <span className="font-mono" style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              LANGUAGE MODE:
            </span>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[
                { id: 'tanglish', label: 'Tanglish' },
                { id: 'en', label: 'English' },
                { id: 'ta', label: 'தமிழ்' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLangChange(item.id)}
                  className="font-mono"
                  style={{
                    padding: '0.26rem 0.55rem',
                    borderRadius: '0.4rem',
                    fontSize: '0.64rem',
                    fontWeight: lang === item.id ? 700 : 500,
                    background:
                      lang === item.id
                        ? 'linear-gradient(135deg, var(--accent-cyan), var(--accent-gold-light))'
                        : 'var(--surface-pill)',
                    color: lang === item.id ? '#06080f' : 'var(--text-secondary)',
                    border: '1px solid var(--glass-border)',
                    cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              padding: '0.55rem 0.9rem',
              background: 'var(--bg-dark)',
              borderBottom: '1px solid var(--glass-border)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.4rem',
            }}
          >
            {[
              { id: 'pipeline', label: '⚡ 8-Stage Pipeline' },
              { id: 'patents', label: '🛡️ 5 IPO Patents' },
              { id: 'services', label: '⚙️ What We Do' },
              { id: 'team', label: '👥 Team Roster' },
              { id: 'inquiry', label: '🚀 Auto-Fill Form' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => triggerIntent(chip.id)}
                className="btn-grey"
                style={{
                  flexShrink: 0,
                  padding: '0.3rem 0.6rem',
                  borderRadius: '0.5rem',
                  fontSize: '0.64rem',
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div
            style={{
              padding: '0.9rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
              overflowY: 'auto',
              flex: 1,
              maxHeight: '42vh',
            }}
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                style={
                  msg.sender === 'user'
                    ? {
                        alignSelf: 'flex-end',
                        marginLeft: '2rem',
                        padding: '0.7rem 0.85rem',
                        borderRadius: '1rem 1rem 0.2rem 1rem',
                        background: 'linear-gradient(135deg, var(--accent-cyan), var(--accent-gold-light))',
                        color: '#06080f',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        lineHeight: 1.5,
                      }
                    : {
                        alignSelf: 'flex-start',
                        marginRight: '1rem',
                        padding: '0.8rem 0.9rem',
                        borderRadius: '1rem 1rem 1rem 0.2rem',
                        background: 'var(--surface-pill)',
                        border: '1px solid var(--glass-border)',
                        color: 'var(--text-primary)',
                        fontSize: '0.78rem',
                        lineHeight: 1.55,
                        whiteSpace: 'pre-line',
                      }
                }
              >
                {msg.text}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            style={{
              padding: '0.75rem',
              background: 'var(--bg-elevated)',
              borderTop: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <button
              type="button"
              onClick={handleSpeechInput}
              className="btn-grey"
              style={{ padding: '0.62rem', borderRadius: '0.7rem', flexShrink: 0 }}
              title="Voice Input"
              aria-label="Voice Input"
            >
              <Mic size={15} />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask K.R.Y.O.S. in English, தமிழ், or Tanglish..."
              className="kry-input"
              style={{ fontSize: '0.76rem', padding: '0.6rem 0.85rem' }}
            />
            <button
              type="submit"
              className="btn-silver"
              style={{ padding: '0.6rem 0.85rem', fontSize: '0.72rem', textTransform: 'uppercase', flexShrink: 0 }}
            >
              <Send size={13} />
              <span>Send</span>
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
