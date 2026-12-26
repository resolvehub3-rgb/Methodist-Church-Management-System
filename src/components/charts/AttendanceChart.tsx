import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

interface AttendanceChartProps {
  averageRate: number;
  presentCount: number;
  absentCount: number;
  newMembersCount: number;
  heightClass?: string;
}

export function AttendanceChart({
  averageRate,
  presentCount,
  absentCount,
  newMembersCount,
  heightClass = 'h-[196px]',
}: AttendanceChartProps) {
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

    const hasData = presentCount + absentCount + newMembersCount > 0;
    const option: echarts.EChartsOption = {
      animationDuration: 550,
      tooltip: {
        trigger: 'item',
        backgroundColor: '#291047',
        borderColor: '#4D2380',
        textStyle: { color: '#FFFFFF', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 12 },
        formatter: '{b}: <strong>{c}</strong> ({d}%)',
      },
      series: [
        {
          name: 'Attendance',
          type: 'pie',
          radius: ['58%', '89%'],
          center: ['50%', '50%'],
          startAngle: 90,
          avoidLabelOverlap: false,
          itemStyle: {
            borderColor: '#FFFFFF',
            borderWidth: 3,
          },
          label: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data: hasData
            ? [
                { value: presentCount, name: 'Present', itemStyle: { color: '#53258A' } },
                { value: absentCount, name: 'Absent', itemStyle: { color: '#CFC4DF' } },
                { value: newMembersCount, name: 'New Members', itemStyle: { color: '#E2B42D' } },
              ]
            : [{ value: 1, name: 'No Records', itemStyle: { color: '#E8E4ED' } }],
        },
      ],
    };

    chart.setOption(option, true);
  }, [presentCount, absentCount, newMembersCount]);

  return (
    <div className={`relative w-full ${heightClass}`}>
      <div
        ref={containerRef}
        data-testid="attendance-chart"
        className="w-full h-full"
        aria-label="Attendance doughnut chart"
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[28px] font-bold text-[#35145E] leading-none tabular-nums">
          {averageRate}%
        </span>
        <span className="text-[11px] font-medium text-[#777381] mt-1">
          Avg. Attendance
        </span>
      </div>
    </div>
  );
}
