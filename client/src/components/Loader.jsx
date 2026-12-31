export default function Loader({ label = 'Loading...' }) {
  return <div role="status" aria-live="polite" aria-busy="true" style={{ padding: 36, textAlign: 'center' }}>{label}</div>;
}
