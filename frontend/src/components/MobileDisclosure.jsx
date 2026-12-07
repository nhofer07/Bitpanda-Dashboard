import { useEffect, useState } from 'react';

// Secondary content stays open on desktop and can be revealed on a phone.
export default function MobileDisclosure({ title, children, className = '' }) {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const change = () => setMobile(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  if (!mobile) return <>{children}</>;
  return <details className={`mobile-disclosure ${className}`} open={!mobile || expanded} onToggle={event => { if (mobile) setExpanded(event.currentTarget.open); }}>
    <summary>{title}</summary>
    {children}
  </details>;
}
