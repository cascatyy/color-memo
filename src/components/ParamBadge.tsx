import { analyzeParamValue } from '../utils/webPlatform';

export function ParamBadge({ value, label }: { value: string; label?: string }) {
  const { polarity } = analyzeParamValue(value);
  return <span className={`param-badge ${polarity}`}>{label && <span className="param-label">{label}</span>}<b>{value || '—'}</b></span>;
}
