import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useLanguage } from '../../language';

// Manager home: today's numbers from GET /api/dashboard/summary.
// Person B / C: add links or more cards here as your pages are finished.
export default function ManagerDashboard() {
  const { t } = useLanguage();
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
      <h2>{t('Dashboard')}</h2>
      <h3 className="section-title">{t("Today's doses")}</h3>
      <div className="tiles">
        <Tile label={t('Total')} value={d.total} />
        <Tile label={t('Given')} value={d.given} tone="good" />
        <Tile label={t('Pending')} value={d.pending} />
        <Tile label={t('Missed')} value={d.missed} tone={d.missed ? 'bad' : undefined} />
      </div>
      <p style={{ margin: '0.7rem 0 0' }}><Link to="/manager/missed" style={{ color: 'var(--teal)', fontWeight: 600 }}>{t('View the missed-dose log →')}</Link></p>

      <h3 className="section-title">{t('Home')}</h3>
      <div className="tiles">
        <Tile label={t('Residents')} value={data.residents} />
        <Tile label={t('Caregivers')} value={data.caregivers} />
        <Tile
          label={t('7-day adherence')}
          value={data.adherence_7d?.pct !== null && data.adherence_7d?.pct !== undefined ? `${data.adherence_7d.pct}%` : '-'}
          tone={data.adherence_7d?.pct !== null && data.adherence_7d?.pct < 80 ? 'warn' : 'good'}
        />
        <Link to="/manager/medicines?filter=supply" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label={t('≤7d supply')} value={data.running_out_soon_count || 0} tone={data.running_out_soon_count ? 'warn' : undefined} />
        </Link>
        <Link to="/manager/medicines?filter=low" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label={t('Low stock')} value={data.low_stock_count} tone={data.low_stock_count ? 'warn' : undefined} />
        </Link>
        <Link to="/manager/medicines?filter=expiring" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label={t('Expiring soon')} value={data.expiring_soon_count} tone={data.expiring_soon_count ? 'warn' : undefined} />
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
