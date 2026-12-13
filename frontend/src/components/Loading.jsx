import { useLanguage } from '../language';

// Shared loading indicator (spinner + text) used while a page fetches data.
export default function Loading({ label = 'Loading…' }) {
  const { t } = useLanguage();
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {t(label)}
    </p>
  );
}
