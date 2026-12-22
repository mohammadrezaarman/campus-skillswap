import React from 'react';
import { formatLabel } from '../utils/format';

const COLOR_MAP = {
  // Green
  active: 'badge-green',
  verified: 'badge-green',
  accepted: 'badge-green',
  completed: 'badge-green',
  attended: 'badge-green',
  rewarded: 'badge-green',
  resolved: 'badge-green',
  incoming: 'badge-green',
  free: 'badge-green',
  true: 'badge-green',

  // Blue / Purple
  scheduled: 'badge-blue',
  enrolled: 'badge-blue',
  qualified: 'badge-blue',
  under_review: 'badge-purple',
  online: 'badge-blue',
  hybrid: 'badge-purple',
  in_person: 'badge-slate',
  group: 'badge-purple',
  individual: 'badge-blue',
  admin: 'badge-purple',

  // Amber
  pending: 'badge-amber',
  paused: 'badge-amber',
  draft: 'badge-slate',
  open: 'badge-amber',
  late_penalty: 'badge-amber',

  // Red
  suspended: 'badge-red',
  removed: 'badge-red',
  rejected: 'badge-red',
  cancelled: 'badge-red',
  disputed: 'badge-red',
  no_show: 'badge-red',
  dismissed: 'badge-slate',
  withdrawn: 'badge-slate',
  outgoing: 'badge-red',
  false: 'badge-red',
};

export default function StatusBadge({ value, label }) {
  if (value === undefined || value === null || value === '') return null;
  const key = String(value).toLowerCase();
  const tone = COLOR_MAP[key] || 'badge-slate';
  return <span className={`badge ${tone}`}>{label ?? formatLabel(String(value))}</span>;
}
