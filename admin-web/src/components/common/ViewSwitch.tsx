/**
 * The views of one page side by side, the chosen one dark: the board's (TasksPage) and the 5S areas' (FiveSPage).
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
  <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-lg border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800">
    {views.map((view) => (
      <button
        key={view.key}
        type="button"
        aria-pressed={value === view.key}
        onClick={() => onChange(view.key)}
        className={`min-h-[44px] px-4 text-[15px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
          value === view.key
            ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
            : 'text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700'
        }`}
      >
        {view.label}
      </button>
    ))}
  </div>
);

export default ViewSwitch;
