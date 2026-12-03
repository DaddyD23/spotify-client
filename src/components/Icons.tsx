// Small inline SVG icons. They use currentColor, so CSS controls their color,
// and they look the same on every OS (unlike emoji).
import type { ReactNode } from 'react';

function Svg({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const PlayIcon = () => (
  <Svg size={16}><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" /></Svg>
);
export const PauseIcon = () => (
  <Svg size={16}><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></Svg>
);
export const PrevIcon = () => (
  <Svg><rect x="5" y="5" width="2.2" height="14" rx="1" /><path d="M19 5.9v12.2a.9.9 0 0 1-1.4.75L9.2 12.75a.9.9 0 0 1 0-1.5l8.4-6.1a.9.9 0 0 1 1.4.75z" /></Svg>
);
export const NextIcon = () => (
  <Svg><rect x="16.8" y="5" width="2.2" height="14" rx="1" /><path d="M5 5.9v12.2a.9.9 0 0 0 1.4.75l8.4-6.1a.9.9 0 0 0 0-1.5L6.4 5.15A.9.9 0 0 0 5 5.9z" /></Svg>
);
export const ShuffleIcon = () => (
  <Svg>
    <path d="M17 3l4 3.5-4 3.5V7.6h-1.6c-1.3 0-2.5.6-3.3 1.7l-4.3 5.9C7 16.8 5.3 17.6 3.6 17.6H2v-2.2h1.6c1 0 1.9-.5 2.5-1.3l4.3-5.9c1.2-1.6 3-2.6 5-2.6H17V3z" />
    <path d="M2 6.4h1.6c1.7 0 3.3.8 4.3 2.2l.8 1.1-1.4 1.9-1.2-1.7c-.6-.8-1.5-1.3-2.5-1.3H2V6.4zM17 14v2.4h-1.6c-1 0-1.9-.5-2.5-1.3l-1.2-1.7-1.4 1.9.8 1.1c1 1.4 2.6 2.2 4.3 2.2H17V21l4-3.5L17 14z" />
  </Svg>
);
export const RepeatIcon = ({ one }: { one?: boolean }) => (
  <Svg>
    <path d="M7 6h10.2V3.5L21 7l-3.8 3.5V8H7a2 2 0 0 0-2 2v2H3v-2a4 4 0 0 1 4-4zM17 18H6.8v2.5L3 17l3.8-3.5V16H17a2 2 0 0 0 2-2v-2h2v2a4 4 0 0 1-4 4z" />
    {one && <text x="12" y="14.6" fontSize="7.5" fontWeight="700" textAnchor="middle" fontFamily="system-ui, sans-serif">1</text>}
  </Svg>
);
export const VolumeIcon = ({ level }: { level: number }) => (
  <Svg>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z" />
    {level === 0 ? (
      <path d="M16 9.4l1.4-1.4 2.1 2.1 2.1-2.1L23 9.4l-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1L16 9.4z" />
    ) : (
      <>
        <path d="M15 8.5a4.5 4.5 0 0 1 0 7l-1.2-1.6a2.5 2.5 0 0 0 0-3.8L15 8.5z" />
        {level >= 50 && <path d="M17.6 5.3a8.5 8.5 0 0 1 0 13.4l-1.2-1.6a6.5 6.5 0 0 0 0-10.2l1.2-1.6z" />}
      </>
    )}
  </Svg>
);
export const DeviceIcon = () => (
  <Svg size={16}>
    <path d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-9zM5 6v8h14V6H5zM8 18h8v2H8z" />
  </Svg>
);
