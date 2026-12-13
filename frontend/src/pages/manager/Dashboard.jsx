import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';

// Manager home: today's numbers from GET /api/dashboard/summary.
// Person B / C: add links or more cards here as your pages are finished.
export default function ManagerDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/dashboard/summary').then((res) => setData(res.data)).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <div className="error-box" role="alert">{error}</div>;
  if (!data) return <Loading />;

  const d = data.doses_today;
  return (
    <section>
      <h2>Dashboard</h2>
      <h3 className="section-title">Today's doses</h3>
      <div className="tiles">
        <Tile label="Total" value={d.total} />
        <Tile label="Given" value={d.given} tone="good" />
        <Tile label="Pending" value={d.pending} />
        <Tile label="Missed" value={d.missed} tone={d.missed ? 'bad' : undefined} />
      </div>
      <p style={{ margin: '0.7rem 0 0' }}><Link to="/manager/missed" style={{ color: 'var(--teal)', fontWeight: 600 }}>View the missed-dose log &rarr;</Link></p>

      <h3 className="section-title">Home</h3>
      <div className="tiles">
        <Tile label="Residents" value={data.residents} />
        <Tile label="Caregivers" value={data.caregivers} />
        <Link to="/manager/medicines?filter=low" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label="Low stock" value={data.low_stock_count} tone={data.low_stock_count ? 'warn' : undefined} />
        </Link>
        <Link to="/manager/medicines?filter=expiring" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label="Expiring soon" value={data.expiring_soon_count} tone={data.expiring_soon_count ? 'warn' : undefined} />
        </Link>
      </div>
    </section>
  );
}

function Tile({ label, value, tone }) {
  return (
    <div className={`tile ${tone ? `tile-${tone}` : ''}`}>
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  );
}
