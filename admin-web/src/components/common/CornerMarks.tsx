/**
 * Four corner marks around a place, the way tape marks one on a 5S floor: "something belongs here". It is the
 * product's own sign: the brand stands in it (BrandMark), and a list with nothing in it is an empty marked place
 * (EmptyState). Decoration only; the element it is drawn in must be positioned.
 */
import React from 'react';

const CORNERS = [
  'left-0 top-0 border-l-[3px] border-t-[3px]',
  'right-0 top-0 border-r-[3px] border-t-[3px]',
  'bottom-0 left-0 border-b-[3px] border-l-[3px]',
  'bottom-0 right-0 border-b-[3px] border-r-[3px]',
];

/** `size` is the length of a mark's arms, as Tailwind classes. */
const CornerMarks: React.FC<{ size?: string; tone?: string }> = ({ size = 'h-3 w-3', tone = 'border-tape' }) => (
  <>
    {CORNERS.map((corner) => (
      <span key={corner} aria-hidden="true" className={`pointer-events-none absolute ${size} ${tone} ${corner}`} />
    ))}
  </>
);

export default CornerMarks;
