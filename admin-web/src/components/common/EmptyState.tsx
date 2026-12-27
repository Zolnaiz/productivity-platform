/**
 * What a list shows when it has nothing yet: an empty marked place, a short message and an optional action.
 */
import React from 'react';
import CornerMarks from './CornerMarks';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}

const EmptyState: React.FC<EmptyStateProps> = ({ icon: Icon, title, description, action }) => {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      {Icon && (
        <div className="relative mb-5 flex h-14 w-14 items-center justify-center text-gray-500 dark:text-gray-400">
          <CornerMarks />
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-gray-600 dark:text-gray-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
};

export default EmptyState;
