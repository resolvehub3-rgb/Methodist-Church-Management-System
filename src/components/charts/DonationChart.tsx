import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { MonthlyDonationPoint } from '../../utils/analytics';
import { formatCompactGHS, formatGHS } from '../../utils/analytics';

interface DonationChartProps {
  points: MonthlyDonationPoint[];
  heightClass?: string;
}

export function DonationChart({ points, heightClass = 'h-[250px]' }: DonationChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el);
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
    const chart = chartRef.current;
    if (!chart) return;

    const hasData = points.some((p) => p.total > 0);
    const maxVal = hasData ? Math.max(1000, ...points.map((p) => p.total)) : 10000;
    const yMax = hasData
      ? (Math.ceil((maxVal * 1.28) / 50000) * 50000 || Math.ceil(maxVal * 1.3))
      : 10000;

    const width = containerRef.current?.clientWidth ?? 600;
    const isNarrow = width < 480;

    const option: echarts.EChartsOption = {
      animationDuration: 550,
      animationEasing: 'cubicOut',
      grid: {
        left: isNarrow ? 6 : 14,
        right: isNarrow ? 6 : 14,
        top: 34,
        bottom: 10,
        containLabel: true,
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(77, 35, 128, 0.05)' } },
        backgroundColor: '#291047',
        borderColor: '#4D2380',
        borderWidth: 1,
        textStyle: { color: '#FFFFFF', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const first = arr[0] as { dataIndex?: number } | undefined;
          const pt = points[first?.dataIndex ?? 0];
          if (!pt) return '';
          return `
            <div style="padding:4px 6px;min-width:170px">
              <div style="font-weight:700;color:#E8BD43;margin-bottom:6px">${pt.label} (${pt.monthKey})</div>
              <div style="display:flex;justify-content:space-between;gap:14px;margin-bottom:3px"><span>Total</span><strong>${formatGHS(pt.total)}</strong></div>
              <div style="display:flex;justify-content:space-between;gap:14px;opacity:.9"><span>Tithes</span><span>${formatGHS(pt.tithes)}</span></div>
              <div style="display:flex;justify-content:space-between;gap:14px;opacity:.9"><span>Offerings</span><span>${formatGHS(pt.offerings)}</span></div>
              <div style="display:flex;justify-content:space-between;gap:14px;opacity:.9"><span>Projects</span><span>${formatGHS(pt.specialProjects)}</span></div>
            </div>
          `;
        },
      },
      xAxis: {
        type: 'category',
        data: points.map((p) => p.label),
        axisLine: { lineStyle: { color: '#E8E4ED' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#777381',
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: isNarrow ? 11 : 12,
          fontWeight: 500,
          margin: 12,
        },
      },
      yAxis: {
        type: 'value',
        max: yMax,
        splitNumber: 4,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: '#EFEBF5', width: 1 } },
        axisLabel: {
          color: '#777381',
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: isNarrow ? 10.5 : 11.5,
          formatter: (val: number) =>
            val === 0
              ? isNarrow ? '0' : 'GH₵0'
              : isNarrow
                ? `${Math.round(val / 1000)}K`
                : formatCompactGHS(val),
        },
      },
      series: [
        {
          name: 'Donations',
          type: 'bar',
          barMaxWidth: 68,
          barWidth: isNarrow ? '58%' : '62%',
          data: points.map((p) => ({
            value: p.total,
            itemStyle: {
              borderRadius: [8, 8, 2, 2],
              color: p.isCurrent
                ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: '#E8BD43' },
                    { offset: 1, color: '#C89812' },
                  ])
                : new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: '#5A2B94' },
                    { offset: 1, color: '#3E1A6C' },
                  ]),
            },
          })),
          label: {
            show: true,
            position: 'top',
            distance: 6,
            color: '#292333',
            fontFamily: 'Montserrat, sans-serif',
            fontSize: isNarrow ? 10 : 11.5,
            fontWeight: 700,
            formatter: (param: unknown) => {
              const val = Number((param as { value?: number })?.value ?? 0);
              if (val <= 0) return '';
              return isNarrow ? `${Math.round(val / 1000)}K` : formatCompactGHS(val);
            },
          },
          emphasis: {
            itemStyle: {
              shadowBlur: 12,
              shadowColor: 'rgba(53, 20, 94, 0.22)',
            },
          },
        },
      ],
    };

    chart.setOption(option, true);
  }, [points]);

  return (
    <div
      ref={containerRef}
      data-testid="donation-chart"
      className={`w-full ${heightClass}`}
      aria-label="Monthly Donation Overview bar chart"
    />
  );
}
