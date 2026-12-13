// Shared loading indicator (spinner + text) used while a page fetches data.
export default function Loading({ label = 'Loading…' }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}
