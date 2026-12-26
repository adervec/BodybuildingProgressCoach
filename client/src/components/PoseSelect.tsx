import { useMemo } from 'react';
import type { Category } from '../lib/types';
import { poseGroups } from '../lib/poses';

/**
 * Pick any pose for any athlete: the division's routine first, then every other stage pose
 * (men's and women's alike) and the appearance views. data-tiles: font.js shows big tiles,
 * not the phone's own dropdown (standard 33).
 */
export function PoseSelect({ category, value, onChange, empty, style }: {
  category: Category | null | undefined;
  value: string;
  onChange: (id: string) => void;
  empty?: string; // a first "no pose" choice, with this label
  style?: React.CSSProperties;
}) {
  const groups = useMemo(() => poseGroups(category), [category]);
  return (
    <select data-tiles="" value={value} onChange={(e) => onChange(e.target.value)} style={style}>
      {empty != null && <option value="">{empty}</option>}
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.poses.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
