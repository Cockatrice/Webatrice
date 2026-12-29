import type { HTMLAttributes } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

import { cx } from '@app/utils';

const LOOK = {
  success: { Icon: CircleCheck, box: 'border-success/40 bg-success/10', icon: 'text-success' },
  info: { Icon: Info, box: 'border-info/40 bg-info/10', icon: 'text-info' },
  warning: { Icon: TriangleAlert, box: 'border-warning/40 bg-warning/10', icon: 'text-warning' },
  error: { Icon: CircleAlert, box: 'border-danger/40 bg-danger/10', icon: 'text-danger' },
};

interface NoticeProps extends HTMLAttributes<HTMLDivElement> {
  severity: keyof typeof LOOK;
}

export default function Notice({ severity, children, ...rest }: NoticeProps) {
  const { Icon, box, icon } = LOOK[severity];
  return (
    <div {...rest} className={cx('flex items-start gap-2 rounded-ui border px-3 py-2 text-sm text-text-primary', box)}>
      <Icon size={18} aria-hidden className={cx('mt-px shrink-0', icon)} />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}
