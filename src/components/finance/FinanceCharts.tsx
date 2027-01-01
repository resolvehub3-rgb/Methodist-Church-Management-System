import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { ArrowRight, BarChart3, LineChart, PieChart, TrendingDown } from 'lucide-react';
import type { FinanceDateRange, FinanceExpenseRequest, FinanceIncomeRecord } from '../../types/finance';
import {
  aggregateExpenseBreakdown,
  aggregateIncomeSourcesDistribution,
  aggregateIncomeVsExpensesSeries,
  aggregateMonthlyIncomeSeries,
  formatGHS,
  toPesewas,
} from '../../utils/financeEngine';
import { FinanceEmptyState } from './FinanceUI';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return reduced;
}

function EChartCanvas({
  option,
  height = 280,
  testId,
}: {
  option: echarts.EChartsOption;
  height?: number;
  testId?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      style={{ height: `${height}px`, width: '100%' }}
      aria-hidden="false"
    />
  );
}

interface CommonChartProps {
  isDark: boolean;
  onViewReport?: () => void;
}

/** 1. Monthly Income Performance — Animated Stacked Vertical Bar Chart (Jan–Dec) */
export function MonthlyIncomeChart({
  incomeRecords,
  year,
  onYearChange,
  isDark,
  onViewReport,
}: CommonChartProps & {
  incomeRecords: readonly FinanceIncomeRecord[];
  year: number;
  onYearChange: (y: number) => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const reducedMotion = usePrefersReducedMotion();

  const data = useMemo(
    () => aggregateMonthlyIncomeSeries(incomeRecords, year, categoryFilter),
    [incomeRecords, year, categoryFilter],
  );

  const option = useMemo<echarts.EChartsOption>(() => {
    const axisColor = isDark ? '#B9D6C0' : '#35523E';
    const gridLine = isDark ? '#24432C' : '#E3EFE5';
    return {
      animation: !reducedMotion,
      animationDuration: 750,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: isDark ? '#13251A' : '#013C12',
        borderColor: isDark ? '#24432C' : '#024D18',
        textStyle: { color: '#FFFFFF', fontSize: 12 },
        valueFormatter: (val) => formatGHS(toPesewas(Number(val ?? 0))),
      },
      legend: {
        top: 0,
        textStyle: { color: axisColor, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { left: 52, right: 16, top: 36, bottom: 26 },
      xAxis: {
        type: 'category',
        data: data.months,
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: axisColor, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
        axisLabel: {
          color: axisColor,
          fontSize: 11,
          formatter: (val: number) => (val >= 1000 ? `${Math.round(val / 1000)}K` : String(val)),
        },
      },
      series: [
        { name: 'Tithes', type: 'bar', stack: 'income', barMaxWidth: 26, itemStyle: { color: '#12C80D' }, data: data.tithes },
        { name: 'Offerings', type: 'bar', stack: 'income', barMaxWidth: 26, itemStyle: { color: isDark ? '#328A48' : '#013C12' }, data: data.offerings },
        { name: 'Donations', type: 'bar', stack: 'income', barMaxWidth: 26, itemStyle: { color: '#64DA61' }, data: data.donations },
        {
          name: 'Others',
          type: 'bar',
          stack: 'income',
          barMaxWidth: 26,
          itemStyle: { color: isDark ? '#9CEB9A' : '#B7EBB5', borderRadius: [6, 6, 0, 0] },
          data: data.others,
        },
      ],
    };
  }, [data, isDark, reducedMotion]);

  return (
    <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl overflow-hidden flex flex-col">
      <div className="bg-[#013C12] px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-white">
          <BarChart3 className="w-4 h-4 text-[#12C80D]" />
          <h3 className="font-display text-sm font-bold">Monthly Income Performance</h3>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Income chart category filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-7 px-2 rounded-lg bg-[#024D18] text-white text-[11px] font-medium border border-[#24432C] focus:outline-none"
          >
            <option value="All">All Categories</option>
            <option value="Tithes">Tithes</option>
            <option value="Offerings">Offerings</option>
            <option value="Donations">Donations</option>
            <option value="Building Project">Building Project</option>
            <option value="Welfare Contributions">Welfare</option>
          </select>
          <select
            aria-label="Income chart year"
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="h-7 px-2 rounded-lg bg-[#024D18] text-white text-[11px] font-medium border border-[#24432C] focus:outline-none"
          >
            {[year + 1, year, year - 1, year - 2].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {onViewReport && (
            <button
              type="button"
              onClick={onViewReport}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9D6C0] hover:text-white cursor-pointer whitespace-nowrap"
            >
              View Report <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      <div className="p-4 flex-1 flex flex-col justify-center min-h-[280px]">
        {data.hasData ? (
          <EChartCanvas option={option} height={260} testId="chart-monthly-income" />
        ) : (
          <FinanceEmptyState
            icon={<BarChart3 className="w-6 h-6" />}
            title={`No Posted Income for ${year}`}
            description="Record tithes, offerings, donations, or verified pledge receipts to populate monthly income analytics."
          />
        )}
      </div>
    </div>
  );
}

/** 2. Income vs Expenses — Animated Progressive Line Chart */
export function IncomeVsExpensesChart({
  incomeRecords,
  expenseRequests,
  year,
  isDark,
  onViewReport,
}: CommonChartProps & {
  incomeRecords: readonly FinanceIncomeRecord[];
  expenseRequests: readonly FinanceExpenseRequest[];
  year: number;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const data = useMemo(
    () => aggregateIncomeVsExpensesSeries(incomeRecords, expenseRequests, year),
    [incomeRecords, expenseRequests, year],
  );

  const option = useMemo<echarts.EChartsOption>(() => {
    const axisColor = isDark ? '#B9D6C0' : '#35523E';
    const gridLine = isDark ? '#24432C' : '#E3EFE5';
    return {
      animation: !reducedMotion,
      animationDuration: 900,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#13251A' : '#013C12',
        borderColor: isDark ? '#24432C' : '#024D18',
        textStyle: { color: '#FFFFFF', fontSize: 12 },
        valueFormatter: (val) => formatGHS(toPesewas(Number(val ?? 0))),
      },
      legend: {
        top: 0,
        textStyle: { color: axisColor, fontSize: 11 },
      },
      grid: { left: 52, right: 16, top: 36, bottom: 26 },
      xAxis: {
        type: 'category',
        data: data.months,
        boundaryGap: false,
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: axisColor, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
        axisLabel: {
          color: axisColor,
          fontSize: 11,
          formatter: (val: number) => (val >= 1000 ? `${Math.round(val / 1000)}K` : String(val)),
        },
      },
      series: [
        {
          name: 'Income',
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { color: '#12C80D', width: 2.5 },
          itemStyle: { color: '#12C80D' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(18, 200, 13, 0.22)' },
              { offset: 1, color: 'rgba(18, 200, 13, 0.01)' },
            ]),
          },
          data: data.income,
        },
        {
          name: 'Expenses',
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { color: isDark ? '#B9D6C0' : '#013C12', width: 2.5 },
          itemStyle: { color: isDark ? '#B9D6C0' : '#013C12' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: isDark ? 'rgba(185,214,192,0.16)' : 'rgba(1,60,18,0.14)' },
              { offset: 1, color: 'rgba(1,60,18,0.01)' },
            ]),
          },
          data: data.expenses,
        },
        {
          name: 'Net Position',
          type: 'line',
          smooth: true,
          symbol: 'none',
          lineStyle: { color: '#E8BD43', width: 1.5, type: 'dashed' },
          itemStyle: { color: '#E8BD43' },
          data: data.net,
        },
      ],
    };
  }, [data, isDark, reducedMotion]);

  return (
    <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl overflow-hidden flex flex-col">
      <div className="bg-[#013C12] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-white">
          <LineChart className="w-4 h-4 text-[#12C80D]" />
          <h3 className="font-display text-sm font-bold">Income vs Expenses</h3>
        </div>
        {onViewReport && (
          <button
            type="button"
            onClick={onViewReport}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9D6C0] hover:text-white cursor-pointer whitespace-nowrap"
          >
            View Report <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col justify-center min-h-[280px]">
        {data.hasData ? (
          <EChartCanvas option={option} height={260} testId="chart-income-vs-expenses" />
        ) : (
          <FinanceEmptyState
            icon={<LineChart className="w-6 h-6" />}
            title="No Cash Flow Activity Yet"
            description="Compare monthly church income, paid expenses, and net surplus once transactions are posted."
          />
        )}
      </div>
    </div>
  );
}

/** 3. Income Sources Distribution — Animated Doughnut Chart */
export function IncomeSourcesChart({
  incomeRecords,
  range,
  isDark,
  onViewReport,
}: CommonChartProps & {
  incomeRecords: readonly FinanceIncomeRecord[];
  range: FinanceDateRange;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const data = useMemo(
    () => aggregateIncomeSourcesDistribution(incomeRecords, range),
    [incomeRecords, range],
  );

  const palette = ['#013C12', '#12C80D', '#43D43E', '#E8BD43', '#8CE889', '#0E702B', '#B9EBB7', '#6E9B78'];

  const option = useMemo<echarts.EChartsOption>(() => ({
    animation: !reducedMotion,
    animationDuration: 750,
    tooltip: {
      trigger: 'item',
      backgroundColor: isDark ? '#13251A' : '#013C12',
      borderColor: isDark ? '#24432C' : '#024D18',
      textStyle: { color: '#FFFFFF', fontSize: 12 },
      formatter: (params: unknown) => {
        const p = params as { name: string; value: number; percent: number };
        return `${p.name}<br/>${formatGHS(toPesewas(p.value))} (${p.percent}%)`;
      },
    },
    series: [
      {
        name: 'Income Sources',
        type: 'pie',
        radius: ['58%', '84%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 4,
          borderColor: isDark ? '#13251A' : '#FFFFFF',
          borderWidth: 2,
        },
        label: { show: false },
        data: data.items.map((item, idx) => ({
          name: item.name,
          value: item.value,
          itemStyle: { color: palette[idx % palette.length] },
        })),
      },
    ],
  }), [data, isDark, reducedMotion]);

  return (
    <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl overflow-hidden flex flex-col">
      <div className="bg-[#013C12] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-white">
          <PieChart className="w-4 h-4 text-[#12C80D]" />
          <h3 className="font-display text-sm font-bold">Income Sources Distribution</h3>
        </div>
        {onViewReport && (
          <button
            type="button"
            onClick={onViewReport}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9D6C0] hover:text-white cursor-pointer whitespace-nowrap"
          >
            Details <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col justify-center min-h-[250px]">
        {data.totalPesewas > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="relative">
              <EChartCanvas option={option} height={190} testId="chart-income-sources" />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-sm font-extrabold text-[#013C12] dark:text-white tabular-nums">
                  {formatGHS(data.totalPesewas, { compact: true })}
                </span>
                <span className="text-[10.5px] text-[#4B6352] dark:text-[#B9D6C0]">Total Income</span>
              </div>
            </div>
            <ul className="space-y-2 text-xs">
              {data.items.slice(0, 6).map((item, idx) => (
                <li key={item.name} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 min-w-0 text-[#23412B] dark:text-[#E5F2E8]">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: palette[idx % palette.length] }}
                    />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="font-semibold text-[#013C12] dark:text-white tabular-nums shrink-0">
                    {item.pct.toFixed(1)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <FinanceEmptyState
            icon={<PieChart className="w-6 h-6" />}
            title="No Income Recorded"
            description="Distribution by tithes, offerings, donations, and funds will appear for the selected period."
          />
        )}
      </div>
    </div>
  );
}

/** 4. Expense Breakdown — Animated Horizontal Bar Chart */
export function ExpenseBreakdownChart({
  expenseRequests,
  range,
  departments,
  isDark,
  onViewReport,
}: CommonChartProps & {
  expenseRequests: readonly FinanceExpenseRequest[];
  range: FinanceDateRange;
  departments: readonly string[];
}) {
  const [deptFilter, setDeptFilter] = useState('All');
  const reducedMotion = usePrefersReducedMotion();

  const data = useMemo(
    () => aggregateExpenseBreakdown(expenseRequests, range, deptFilter),
    [expenseRequests, range, deptFilter],
  );

  const option = useMemo<echarts.EChartsOption>(() => {
    const axisColor = isDark ? '#B9D6C0' : '#35523E';
    const gridLine = isDark ? '#24432C' : '#E3EFE5';
    const ordered = [...data.items].slice(0, 7).reverse();
    return {
      animation: !reducedMotion,
      animationDuration: 750,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: isDark ? '#13251A' : '#013C12',
        borderColor: isDark ? '#24432C' : '#024D18',
        textStyle: { color: '#FFFFFF', fontSize: 12 },
        valueFormatter: (val) => formatGHS(toPesewas(Number(val ?? 0))),
      },
      grid: { left: 108, right: 64, top: 8, bottom: 20 },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
        axisLabel: {
          color: axisColor,
          fontSize: 10.5,
          formatter: (val: number) => (val >= 1000 ? `${Math.round(val / 1000)}K` : String(val)),
        },
      },
      yAxis: {
        type: 'category',
        data: ordered.map((i) => i.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: axisColor, fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          data: ordered.map((i) => i.value),
          itemStyle: {
            borderRadius: [0, 6, 6, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#024D18' },
              { offset: 1, color: '#12C80D' },
            ]),
          },
          label: {
            show: true,
            position: 'right',
            color: isDark ? '#FFFFFF' : '#013C12',
            fontSize: 10.5,
            fontWeight: 600,
            formatter: (params: unknown) => formatGHS(toPesewas(Number((params as { value: number }).value ?? 0)), { compact: true }),
          },
        },
      ],
    };
  }, [data, isDark, reducedMotion]);

  return (
    <div className="bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl overflow-hidden flex flex-col">
      <div className="bg-[#013C12] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-white">
          <TrendingDown className="w-4 h-4 text-[#12C80D]" />
          <h3 className="font-display text-sm font-bold">Expense Breakdown</h3>
        </div>
        <div className="flex items-center gap-2">
          {departments.length > 0 && (
            <select
              aria-label="Filter expenses by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-7 px-2 rounded-lg bg-[#024D18] text-white text-[11px] border border-[#24432C] focus:outline-none max-w-[120px]"
            >
              <option value="All">All Depts</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          )}
          {onViewReport && (
            <button
              type="button"
              onClick={onViewReport}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9D6C0] hover:text-white cursor-pointer whitespace-nowrap"
            >
              Report <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      <div className="p-4 flex-1 flex flex-col justify-center min-h-[250px]">
        {data.totalPesewas > 0 ? (
          <EChartCanvas option={option} height={210} testId="chart-expense-breakdown" />
        ) : (
          <FinanceEmptyState
            icon={<TrendingDown className="w-6 h-6" />}
            title="No Paid Expenses"
            description="Approved and paid expenditure by category and ministry will appear here."
          />
        )}
      </div>
    </div>
  );
}
