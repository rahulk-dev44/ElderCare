import {
  CalendarCheck, Check, ClipboardPlus, MessageCircle, Pill, TriangleAlert,
} from 'lucide-react';
import LoginForm from '../components/LoginForm';
import { LanguageSelect, useLanguage } from '../language';
import { ThemeToggle } from '../theme';
import './landing.css';

// Public homepage for ElderCare: what the system does, and sign-in for staff.
// Shown at / and /login while signed out (see App.jsx). Once signed in,
// users are redirected to their role home and never see this page.
// All user-visible text goes through t() (src/language.jsx): English keys
// with Hindi/Kannada translations, falling back to English when untranslated.
//
// Photography: Unsplash (free to use) — files live in frontend/public/images/.

const FEATURES = [
  {
    icon: CalendarCheck,
    title: 'On-time dose rounds',
    text: 'Every resident’s schedule for the day in one list — mark doses given or not given in seconds, right from the phone.',
  },
  {
    icon: MessageCircle,
    title: 'WhatsApp reminders',
    text: 'When a dose falls due, the assigned caregiver gets a WhatsApp reminder with the medicine, dosage and care notes.',
  },
  {
    icon: TriangleAlert,
    title: 'Missed-dose log',
    text: 'Anything not given within 30 minutes is flagged automatically, so managers and doctors can follow up the same day.',
  },
  {
    icon: Pill,
    title: 'Stock & expiry watch',
    text: 'Medicine stock is tracked in units. Low stock and near-expiry items surface before they become emergencies.',
  },
];

const STEPS = [
  {
    icon: ClipboardPlus,
    title: 'Doctor prescribes',
    text: 'The doctor sets the medicine, dosage and times for each resident.',
  },
  {
    icon: CalendarCheck,
    title: 'Caregiver confirms',
    text: 'Caregivers see today’s doses, get WhatsApp reminders, and record given / not given.',
  },
  {
    icon: MessageCircle,
    title: 'Manager oversees',
    text: 'The manager watches the day unfold — pending, missed, stock and alert delivery — all in one dashboard.',
  },
];

const CHECKLIST = [
  'WhatsApp dose reminders to caregivers',
  'Missed doses flagged automatically',
  'Low-stock and expiry warnings',
];

export default function Landing() {
  const { t } = useLanguage();
  return (
    <div className="landing">
      {/* ---------- header ---------- */}
      <header className="landing-header">
        <a className="landing-brand" href="#top">
          <span className="brand-icon" aria-hidden="true"><Pill size={20} /></span>
          ElderCare
        </a>
        <nav className="landing-nav" aria-label={t('Main menu')}>
          <a href="#features">{t('Features')}</a>
          <a href="#how">{t('How it works')}</a>
          <LanguageSelect hideLabel />
          <ThemeToggle />
          <a className="btn btn-primary btn-small landing-signin" href="#login">{t('Sign in')}</a>
        </nav>
      </header>

      {/* ---------- hero + sign-in ---------- */}
      <section className="hero" id="top">
        <div className="hero-text">
          <p className="eyebrow">{t('Medicine management for old-age homes')}</p>
          <h1>{t('Every dose on time.')}<br />{t('Every resident cared for.')}</h1>
          <p className="hero-sub">
            {t('ElderCare organises the daily medicine round — schedules, caregiver reminders on WhatsApp, stock levels and missed-dose tracking — so nothing depends on memory or paper registers.')}
          </p>
          <ul className="hero-checklist">
            {CHECKLIST.map((item) => (
              <li key={item}><Check size={18} aria-hidden="true" /> {t(item)}</li>
            ))}
          </ul>
          <div className="hero-ctas">
            <a className="btn btn-primary hero-cta" href="#login">{t('Sign in to ElderCare')}</a>
            <a className="btn btn-outline hero-cta" href="#features">{t('See how it helps')}</a>
          </div>
        </div>

        <div className="hero-card" id="login">
          <div className="hero-card-media">
            <img src="/images/hero-care.jpg" alt={t('A nurse caring for an elderly resident')} fetchPriority="high" />
            <div className="float-chip float-chip-wa" aria-hidden="true">
              <span className="float-icon float-icon-wa"><MessageCircle size={18} /></span>
              <span>
                <strong>{t('WhatsApp reminder sent')}</strong>
                <small>{t('To caregiver · just now')}</small>
              </span>
            </div>
            <div className="float-chip float-chip-dose" aria-hidden="true">
              <span className="float-icon float-icon-dose"><Check size={18} /></span>
              <span>
                <strong>{t('8:00 AM dose given')}</strong>
                <small>Paracetamol · Room 101</small>
              </span>
            </div>
          </div>
          <div className="hero-card-body">
            <LoginForm />
          </div>
        </div>
      </section>

      {/* ---------- features ---------- */}
      <section className="landing-section" id="features">
        <p className="eyebrow">{t('Why ElderCare')}</p>
        <h2>{t('Built for the daily medicine round')}</h2>
        <div className="feature-grid">
          {FEATURES.map((f) => (
            <article className="feature-card" key={f.title}>
              <span className="feature-icon" aria-hidden="true"><f.icon size={24} /></span>
              <h3>{t(f.title)}</h3>
              <p>{t(f.text)}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section className="landing-section landing-split" id="how">
        <div className="split-media">
          <img src="/images/doctor-review.jpg" alt={t('A doctor reviewing medication with an elderly resident')} loading="lazy" />
        </div>
        <div>
          <p className="eyebrow">{t('How it works')}</p>
          <h2>{t('One round, three roles, no gaps')}</h2>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="step-num" aria-hidden="true">{i + 1}</span>
                <div>
                  <h3>{t(s.title)}</h3>
                  <p>{t(s.text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- care promise ---------- */}
      <section className="landing-section landing-split landing-split-reverse">
        <div>
          <p className="eyebrow">{t('Less paperwork, more care')}</p>
          <h2>{t('Time saved at the desk is time spent with residents')}</h2>
          <p className="split-text">
            {t('Registers, memory and end-of-day reconciliation are where doses get missed. ElderCare keeps one shared, always-current record of the round — who was given what, when, and what still needs attention — so staff can spend their time on care, not paperwork.')}
          </p>
        </div>
        <div className="split-media">
          <img src="/images/care-hands.jpg" alt={t('Hands clasped together in comfort and care')} loading="lazy" />
        </div>
      </section>

      {/* ---------- footer ---------- */}
      <footer className="landing-footer">
        <span className="landing-brand landing-brand-sm">
          <span className="brand-icon brand-icon-sm" aria-hidden="true"><Pill size={16} /></span>
          ElderCare
        </span>
        <p>{t('Medicine management for old-age homes.')} <span className="muted">{t('© 2026 ElderCare · Photography via Unsplash')}</span></p>
      </footer>
    </div>
  );
}
