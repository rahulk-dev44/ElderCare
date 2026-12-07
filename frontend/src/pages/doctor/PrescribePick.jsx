import ResidentList from '../../components/ResidentList';

// Step 1 of prescribing: choose the resident (reuses Person B's searchable list).
export default function PrescribePick() {
  return (
    <>
      <p className="muted" style={{ marginBottom: 0 }}>Choose the resident you want to write a prescription for.</p>
      <ResidentList basePath="/doctor/prescribe" />
    </>
  );
}
