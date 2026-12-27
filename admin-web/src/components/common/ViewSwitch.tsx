/**
 * The views of one page side by side, the chosen one raised: the board's (TasksPage) and the 5S areas' (FiveSPage).
 * They show the same records differently, so this is a row of pressed buttons and not a set of tabs.
 */
interface ViewSwitchProps<View extends string> {
  label: string;
  views: Array<{ key: View; label: string }>;
  /** Null where the page is showing something that is none of its views. */
  value: View | null;
  onChange: (view: View) => void;
}

const ViewSwitch = <View extends string>({ label, views, value, onChange }: ViewSwitchProps<View>) => (
  <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-lg bg-gray-200/70 p-[3px] dark:bg-gray-800">
    {views.map((view) => (
      <button
        key={view.key}
        type="button"
        aria-pressed={value === view.key}
        onClick={() => onChange(view.key)}
        className={`min-h-[38px] rounded-md px-3.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
          value === view.key
            ? 'bg-white text-gray-900 ring-1 ring-gray-300 dark:bg-gray-600 dark:text-white dark:ring-gray-500'
            : 'text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
        }`}
      >
        {view.label}
      </button>
    ))}
  </div>
);

export default ViewSwitch;
