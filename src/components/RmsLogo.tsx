import React from 'react';

interface RmsLogoProps {
  logoDataUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  size?: number;
}

export const RmsLogo: React.FC<RmsLogoProps> = ({
  logoDataUrl,
  primaryColor = '#0F5132',
  accentColor = '#B48A1E',
  size = 36,
}) => {
  if (logoDataUrl && (logoDataUrl.startsWith('data:image/') || logoDataUrl.startsWith('https://'))) {
    return (
      <img
        src={logoDataUrl}
        alt="Organization Logo"
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className="rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
      />
    );
  }

  // Original REZA MANAGEMENT SYSTEM geometric octagonal seal monogram
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-label="REZA MANAGEMENT SYSTEM Logo"
    >
      <polygon
        points="14,2 30,2 42,14 42,30 30,42 14,42 2,30 2,14"
        fill={primaryColor}
      />
      <polygon
        points="15.5,5.5 28.5,5.5 38.5,15.5 38.5,28.5 28.5,38.5 15.5,38.5 5.5,28.5 5.5,15.5"
        stroke={accentColor}
        strokeWidth="1.4"
        fill="none"
      />
      <path
        d="M13 30V14H20.2C23.1 14 24.8 15.6 24.8 18.2C24.8 20.1 23.8 21.5 22 22.1L25.4 30H21.7L18.7 22.7H16.3V30H13ZM16.3 19.9H19.8C20.9 19.9 21.5 19.3 21.5 18.3C21.5 17.3 20.9 16.7 19.8 16.7H16.3V19.9Z"
        fill="#FFFFFF"
      />
      <path d="M27.2 30V14H30.5V30H27.2Z" fill={accentColor} />
    </svg>
  );
};
