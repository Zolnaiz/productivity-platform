/** A person's initials in a small circle, beside their name (which says who it is, so the circle is decoration). */
import React from 'react';
import { initialsOf } from './initials';

const Avatar: React.FC<{ name: string }> = ({ name }) => (
  <span
    aria-hidden="true"
    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-200 text-[10px] font-semibold text-gray-800 dark:bg-gray-600 dark:text-white"
  >
    {initialsOf(name)}
  </span>
);

export default Avatar;
