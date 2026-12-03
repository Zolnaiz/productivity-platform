/**
 * One indicator over time: measured months as a solid line, the forecast dashed from the last actual, the path from
 * the baseline to the target as a thin line, and a what-if dotted when one is being tried (the national model's
 * dashboard: history and forecast as one line, baseline beside simulated). Rows from monitoringRules.ts chartRows.
 */
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { chartTheme } from '../charts/palette';
import type { ChartRow } from './monitoringRules';
import { formatValue } from './monitoringRules';

interface Props {
  rows: ChartRow[];
  unit: string;
  height?: number;
}

const IndicatorChart = ({ rows, unit, height = 180 }: Props) => {
  const { t } = useTranslation();
  const { isDarkMode } = useTheme();
  const theme = chartTheme(isDarkMode);
  if (!rows.length) return null;

  return (
    <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={theme.ink.grid} />
          <XAxis
            dataKey="period"
            tickFormatter={(period: string) => period.slice(2).replace('-', '/')}
            axisLine={{ stroke: theme.ink.axis }}
            tickLine={false}
            tick={{ fill: theme.ink.muted, fontSize: 11 }}
          />
          <YAxis width={48} axisLine={false} tickLine={false} tick={{ fill: theme.ink.muted, fontSize: 11 }} tickFormatter={(value: number) => formatValue(value)} />
          <Tooltip
            formatter={(value: number, name: string) => [formatValue(value, unit), t(`monitoring.series.${name}`)]}
            labelFormatter={(period: string) => period}
            contentStyle={{ background: theme.ink.tooltipBg, borderColor: theme.ink.tooltipBorder, color: theme.ink.primary }}
          />
          <Line type="monotone" dataKey="path" stroke={theme.ink.muted} strokeWidth={1} dot={false} connectNulls isAnimationActive={false} />
          <Line type="monotone" dataKey="actual" stroke={theme.series} strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="forecast" stroke={theme.series} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="simulated" stroke="#d97706" strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default IndicatorChart;
