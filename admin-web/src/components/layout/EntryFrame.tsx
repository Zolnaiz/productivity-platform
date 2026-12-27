/**
 * The frame of the pages before signing in (sign-in, register, invitation, password reset): the form on one side and
 * a floor plan on the other. On a phone the plan goes and the brand stands above the form.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import BrandMark from '../common/BrandMark';

/** Areas of the drawn floor: place and size on a 520 x 420 plan, and the code on the area's label. */
const AREAS = [
  { code: 'A01', x: 24, y: 28, width: 150, height: 112 },
  { code: 'A02', x: 214, y: 28, width: 282, height: 112 },
  { code: 'A03', x: 24, y: 188, width: 210, height: 204 },
  { code: 'B01', x: 282, y: 188, width: 214, height: 88 },
  { code: 'B02', x: 282, y: 304, width: 214, height: 88 },
];

const ARM = 16;

/** The corner marks of one area as a single line. */
const marks = ({ x, y, width, height }: (typeof AREAS)[number]) => {
  const right = x + width;
  const bottom = y + height;
  return [
    `M${x} ${y + ARM}V${y}H${x + ARM}`,
    `M${right - ARM} ${y}H${right}V${y + ARM}`,
    `M${right} ${bottom - ARM}V${bottom}H${right - ARM}`,
    `M${x + ARM} ${bottom}H${x}V${bottom - ARM}`,
  ].join('');
};

/** A 5S walk: each area in its marks, and the route between them. A picture, not anybody's figures. */
const FloorDrawing: React.FC = () => (
  <svg viewBox="0 0 520 420" aria-hidden="true" className="w-full max-w-[560px]">
    {AREAS.map((area) => (
      <g key={area.code}>
        <rect x={area.x} y={area.y} width={area.width} height={area.height} className="fill-white/[0.04]" />
        <path d={marks(area)} fill="none" strokeWidth="3.5" className="stroke-tape" />
        <rect x={area.x + 14} y={area.y + 14} width="44" height="22" rx="3" className="fill-white/90" />
        <text x={area.x + 36} y={area.y + 29.5} textAnchor="middle" fontSize="13" fontWeight="600" className="fill-gray-900">
          {area.code}
        </text>
      </g>
    ))}
    <path
      d="M99 420V164H355V140M99 290H258V232H282M258 290V348H282"
      fill="none"
      strokeWidth="2"
      strokeDasharray="3 7"
      strokeLinecap="round"
      className="stroke-blue-400"
    />
    <circle cx="99" cy="164" r="5" className="fill-blue-400" />
    <circle cx="258" cy="290" r="5" className="fill-blue-400" />
  </svg>
);

const EntryFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen bg-white dark:bg-gray-900">
      <div className="hidden w-[46%] max-w-[720px] flex-col justify-between bg-gray-900 p-12 text-white dark:bg-gray-950 lg:flex">
        <p className="flex items-center gap-3 text-lg font-semibold">
          <BrandMark />
          {t('nav.brand')}
        </p>
        <FloorDrawing />
        <p className="max-w-md text-[15px] leading-relaxed text-gray-300">{t('landing.headline')}</p>
      </div>
      <main className="flex flex-1 flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <p className="mb-10 flex items-center gap-3 text-lg font-semibold text-gray-900 dark:text-white lg:hidden">
            <BrandMark />
            {t('nav.brand')}
          </p>
          {children}
        </div>
      </main>
    </div>
  );
};

export default EntryFrame;
