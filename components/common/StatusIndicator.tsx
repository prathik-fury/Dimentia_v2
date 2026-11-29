'use client';

import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';

export type SemanticTone = 'critical' | 'warning' | 'nominal' | 'neutral' | 'unknown';

interface StatusLabelProps {
  tone: SemanticTone;
  label: string;
  icon?: 'alert' | 'warning' | 'check' | 'wifi' | 'wifi-off' | 'unknown' | 'muted';
}

const TONE_CLASSES: Record<SemanticTone, string> = {
  critical: 'text-red-700 bg-red-50 border-red-200',
  warning: 'text-amber-800 bg-amber-50 border-amber-200',
  nominal: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  neutral: 'text-slate-700 bg-slate-100 border-slate-200',
  unknown: 'text-slate-600 bg-slate-50 border-slate-200',
};

export function StatusLabel({ tone, label, icon }: StatusLabelProps) {
  const renderIcon = () => {
    switch (icon) {
      case 'alert':
        return <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'warning':
        return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'check':
        return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'wifi':
        return <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'wifi-off':
        return <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'unknown':
        return <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'muted':
        return <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      default:
        if (tone === 'critical') return <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        if (tone === 'warning') return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        if (tone === 'nominal') return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        if (tone === 'unknown') return <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        return <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]}`}
    >
      {renderIcon()}
      <span>{label}</span>
    </span>
  );
}
