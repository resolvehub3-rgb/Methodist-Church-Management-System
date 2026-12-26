interface ChurchLogoLoaderProps {
  size?: 'md' | 'lg';
  label?: string;
  fullScreen?: boolean;
  overlay?: boolean;
}

const SIZE_MAP = {
  md: {
    container: 'w-20 h-20',
    logo: 'w-12 h-12',
    strokeWidth: 4.5,
  },
  lg: {
    container: 'w-28 h-28',
    logo: 'w-18 h-18',
    strokeWidth: 5,
  },
} as const;

export function ChurchLogoLoader({
  size = 'lg',
  label,
  fullScreen = false,
  overlay = false,
}: ChurchLogoLoaderProps) {
  const { container, logo, strokeWidth } = SIZE_MAP[size];

  const spinner = (
    <div className="flex flex-col items-center justify-center gap-3" role="status" aria-live="polite">
      <div className={`relative flex items-center justify-center ${container}`}>
        {/* Rotating tri-color ring using exact Methodist Church Ghana logo colors: red, blue, and yellow */}
        <svg
          className="absolute inset-0 w-full h-full animate-spin"
          viewBox="0 0 100 100"
          aria-hidden="true"
        >
          {/* Subtle neutral track */}
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#E8E4ED"
            strokeWidth={strokeWidth}
            opacity="0.55"
          />
          {/* Red arc */}
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#ED1C24"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray="78 198.5"
            transform="rotate(-90 50 50)"
          />
          {/* Blue arc */}
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#0054A6"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray="78 198.5"
            transform="rotate(30 50 50)"
          />
          {/* Yellow arc */}
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#F4B828"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray="78 198.5"
            transform="rotate(150 50 50)"
          />
        </svg>

        {/* Stationary church logo centered inside the spinning ring */}
        <div className="relative z-10 rounded-full bg-white shadow-sm p-1 flex items-center justify-center">
          <img
            src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
            alt="The Methodist Church Ghana"
            className={`${logo} object-contain rounded-full select-none`}
          />
        </div>
      </div>

      {label && (
        <p className="text-sm font-medium text-[#35145E] tracking-wide">
          {label}
        </p>
      )}
    </div>
  );

  if (!fullScreen) {
    return spinner;
  }

  return (
    <div
      className={
        overlay
          ? 'fixed inset-0 z-50 flex items-center justify-center bg-[#F7F5FA]/80 backdrop-blur-[2px]'
          : 'min-h-screen w-full flex items-center justify-center bg-[#F7F5FA]'
      }
    >
      {spinner}
    </div>
  );
}
