import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { IntelligenceForecast } from '../../types/intelligence';
import { BarChart3 } from 'lucide-react';

interface IntelligenceForecastChartProps {
  forecast: IntelligenceForecast;
  isDark?: boolean;
}

export function IntelligenceForecastChart({ forecast, isDark = false }: IntelligenceForecastChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!containerRef.current || forecast.status !== 'Available') return;

    const chart = chartRef.current ?? echarts.init(containerRef.current);
    chartRef.current = chart;

    const labels = forecast.points.map((p) => p.label);
    const actualSeries = forecast.points.map((p) => (p.isForecast ? null : p.actualValue ?? null));

    // Bridge last actual point into projected series for visual continuity
    const lastActualIdx = forecast.points.reduce(
      (acc, p, idx) => (!p.isForecast ? idx : acc),
      -1,
    );
    const projectedSeries = forecast.points.map((p, idx) => {
      if (p.isForecast) return p.projectedValue ?? null;
      if (idx === lastActualIdx) return p.actualValue ?? null;
      return null;
    });

    const axisText = isDark ? '#B9D6C0' : '#4B6352';
    const gridLine = isDark ? 'rgba(185,214,192,0.12)' : 'rgba(2,77,24,0.08)';

    chart.setOption({
      animationDuration: 550,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#0D1C12' : '#FFFFFF',
        borderColor: isDark ? '#24432C' : '#D4E4D7',
        textStyle: { color: isDark ? '#FFFFFF' : '#013C12', fontSize: 12 },
        valueFormatter: (value: unknown) => {
          if (typeof value !== 'number') return '—';
          return forecast.unit === 'GHS'
            ? `GH₵ ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : Math.round(value).toLocaleString('en-US');
        },
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: axisText, fontSize: 11 },
      },
      grid: { left: 48, right: 16, top: 34, bottom: 28 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: axisText, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine } },
        axisLabel: {
          color: axisText,
          fontSize: 11,
          formatter: (v: number) =>
            forecast.unit === 'GHS'
              ? v >= 1000
                ? `${(v / 1000).toFixed(0)}K`
                : String(v)
              : String(v),
        },
      },
      series: [
        {
          name: 'Actual',
          type: 'line',
          data: actualSeries,
          smooth: true,
          symbolSize: 6,
          lineStyle: { color: '#024D18', width: 2.5 },
          itemStyle: { color: '#024D18' },
          areaStyle: {
            color: isDark ? 'rgba(18,200,13,0.12)' : 'rgba(2,77,24,0.08)',
          },
        },
        {
          name: 'Projected',
          type: 'line',
          data: projectedSeries,
          smooth: true,
          symbolSize: 6,
          lineStyle: { color: '#12C80D', width: 2.5, type: 'dashed' },
          itemStyle: { color: '#12C80D' },
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, [forecast, isDark]);

  useEffect(() => {
    return () => {
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  if (forecast.status === 'Insufficient Data') {
    return (
      <div className="rounded-2xl border border-dashed border-[#CBE0CF] dark:border-[#24432C] bg-[#F7FBF8] dark:bg-[#0D1C12] p-5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EAF5EC] dark:bg-[#1B3524] text-[#024D18] dark:text-[#86EFAC] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#013C12] dark:text-white">
              {forecast.metricName} ({forecast.horizonMonths}-Month Forecast)
            </div>
            <div className="text-[11px] font-bold text-[#92400E] dark:text-[#FCD34D] mt-0.5">
              Insufficient Historical Data
            </div>
            <p className="text-xs text-[#35523E] dark:text-[#B9D6C0] mt-1 leading-relaxed">
              {forecast.summary}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#D9E7DC] dark:border-[#24432C] bg-white dark:bg-[#13251A] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
        <div>
          <h4 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
            {forecast.metricName} — {forecast.horizonMonths}-Month Forecast
          </h4>
          <p className="text-[11.5px] text-[#4B6352] dark:text-[#B9D6C0] mt-0.5">
            Confidence: <strong className="text-[#013C12] dark:text-white">{forecast.confidence}</strong> · Solid = Actual · Dashed = Projected
          </p>
        </div>
      </div>
      <div ref={containerRef} className="w-full h-[210px]" />
      <p className="text-[11.5px] text-[#35523E] dark:text-[#C5DCC9] mt-2 leading-relaxed">
        {forecast.summary}
      </p>
      <div className="mt-2 pt-2 border-t border-[#E6EFE8] dark:border-[#24432C] text-[10.5px] text-[#55705D] dark:text-[#8FB498]">
        <strong>Assumptions:</strong> {forecast.assumptions.join(' ')}
      </div>
    </div>
  );
}
