import type { ReactNode, SVGProps } from 'react';

function Icon({ size = 18, children, ...rest }: SVGProps<SVGSVGElement> & { size?: number; children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const SidebarIcon = () => (
  <Icon><rect x="2.5" y="3" width="13" height="12" rx="2" /><path d="M7 3v12" /></Icon>
);
export const EyeIcon = () => (
  <Icon><path d="M1.5 9s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5S1.5 9 1.5 9z" /><circle cx="9" cy="9" r="2.2" /></Icon>
);
export const PencilIcon = () => (
  <Icon><path d="M3 15l.8-3.4 8.3-8.3a1.5 1.5 0 0 1 2.1 0l.5.5a1.5 1.5 0 0 1 0 2.1l-8.3 8.3z" /><path d="M11 4.5l2.5 2.5" /></Icon>
);
export const SunIcon = () => (
  <Icon><circle cx="9" cy="9" r="3.2" /><path d="M9 1.8v1.6M9 14.6v1.6M1.8 9h1.6M14.6 9h1.6M3.9 3.9l1.1 1.1M13 13l1.1 1.1M14.1 3.9 13 5M5 13l-1.1 1.1" /></Icon>
);
export const MoonIcon = () => (
  <Icon><path d="M15 10.6A6.3 6.3 0 0 1 7.4 3 6.3 6.3 0 1 0 15 10.6z" /></Icon>
);
export const MoreIcon = () => (
  <Icon fill="currentColor" stroke="none"><circle cx="4" cy="9" r="1.4" /><circle cx="9" cy="9" r="1.4" /><circle cx="14" cy="9" r="1.4" /></Icon>
);
export const CloseIcon = () => <Icon><path d="M4.5 4.5l9 9M13.5 4.5l-9 9" /></Icon>;
export const FolderIcon = () => <Icon size={16}><path d="M1.75 4.25v8.5h12.5v-7h-6l-1.5-1.5z" /></Icon>;
export const PlusIcon = () => <Icon size={16}><path d="M8 3v10M3 8h10" /></Icon>;
export const ChevronIcon = ({ open }: { open: boolean }) => (
  <Icon size={12} strokeWidth={1.6} className="chevron" style={{ transform: `rotate(${open ? 90 : 0}deg)` }}>
    <path d="M4.5 2.5 8 6l-3.5 3.5" />
  </Icon>
);
