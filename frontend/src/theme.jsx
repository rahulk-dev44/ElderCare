import { createContext, useContext, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useLanguage } from './language';

const ThemeContext = createContext({ theme: 'light', toggle: () => {} });
export const useTheme = () => useContext(ThemeContext);

const STORAGE_KEY = 'medcare-theme';

function initialTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* private mode etc. — fall through to OS preference */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// Provides light/dark theme via <html data-theme="..."> (styles.css variables
// do the rest) and persists the user's choice. index.html has a tiny inline
// script that sets the same attribute before first paint to avoid flashing.
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  const toggle = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

// Sun/Moon icon button. Pass className to fit each surface
// (sidebar footer, mobile top bar on teal, landing header).
export function ThemeToggle({ className = 'icon-btn' }) {
  const { theme, toggle } = useTheme();
  const { t } = useLanguage();
  const label = t(theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode');
  return (
    <button type="button" className={className} onClick={toggle} aria-label={label} title={label}>
      {theme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    </button>
  );
}
