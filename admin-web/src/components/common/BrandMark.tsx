/**
 * The product's sign: a thing in its marked place. Drawn rather than an image, so it is sharp at any size and takes
 * the colour of the text around it. The phone app draws the same one (mobile-flutter/lib/widgets/brand_mark.dart).
 */
import React from 'react';

const BrandMark: React.FC<{ className?: string }> = ({ className = 'h-7 w-7' }) => (
  <svg viewBox="0 0 28 28" aria-hidden="true" className={`shrink-0 ${className}`}>
    <path d="M2 9V2h7M19 2h7v7M26 19v7h-7M9 26H2v-7" fill="none" strokeWidth="3" className="stroke-tape" />
    <rect x="8" y="8" width="12" height="12" rx="1.5" fill="currentColor" />
  </svg>
);

export default BrandMark;
