import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, CartesianGrid, Cell, Legend, Pie, PieChart, RadialBar, RadialBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Scroller } from '@/components/Scroller';
import { currentCostsQuery } from '@/lib/v2/queries';
import { chartAxisStroke, chartAxisTick, chartCursorFill, chartGridStroke, chartMutedFill, chartTooltipContentStyle, chartTooltipLabelStyle } from '@/lib/chartTheme';
import { DASH, formatAmount, formatCount, formatUsd, isFiniteNumber } from '@/lib/format';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Eyebrow, StatStrip, StatTile } from '../ops';

const SERIES = ['var(--color-chart-1)', 'var(--color-chart-2)', 'var(--color-chart-3)', 'var(--color-chart-4)', 'var(--color-chart-5)'];
const CPU_FILL = 'var(--color-chart-1)';
const MEMORY_FILL = 'var(--color-chart-2)';

const num = (value: unknown): number => (isFiniteNumber(value) ? value : 0);

const formatCurrency = (value: unknown) => formatUsd(value, 4);

function formatPercentValue(value: unknown): string {
  return isFiniteNumber(value) ? `${value.toFixed(1)}%` : DASH;
}

function formatCoresValue(value: unknown): string {
  if (!isFiniteNumber(value)) return DASH;
  return value >= 1 || value === 0 ? `${formatAmount(value)} cores` : `${Math.round(value * 1000)}m`;
}

function topOf<T>(items: T[] | undefined, name: (item: T) => string, value: (item: T) => number) {
  return (items ?? [])
    .filter((item) => isFiniteNumber(value(item)))
    .map((item) => ({ name: name(item), value: value(item) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)
    .map((d, i) => ({ ...d, fill: SERIES[i % SERIES.length] }));
}

const percentOf = (used: number | undefined, capacity: number | undefined) => (capacity && capacity > 0 && isFiniteNumber(used) ? (used / capacity) * 100 : 0);

function NoData({ children = 'No data available', height = 'h-[250px]' }: { children?: ReactNode; height?: string }) {
  return <div className={`${height} grid place-items-center text-xs text-subtle`}>{children}</div>;
}

function NamespaceBars({ data, format, label }: { data: { name: string; value: number; fill: string }[]; format: (v: number) => string; label: string }) {
  if (data.length === 0) return <NoData height="h-[320px]" />;
  return (
    <div className="h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical">
          <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
          <XAxis type="number" tickFormatter={(v) => format(Number(v))} tick={chartAxisTick} stroke={chartAxisStroke} />
          <YAxis type="category" dataKey="name" width={130} tick={chartAxisTick} stroke={chartAxisStroke} />
          <Tooltip formatter={(v) => [format(Number(v)), label]} contentStyle={chartTooltipContentStyle} labelStyle={chartTooltipLabelStyle} cursor={{ fill: chartCursorFill }} />
          <Bar dataKey="value" radius={[0, 3, 3, 0]}>
            {data.map((entry, index) => (
              <Cell key={index} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface Consumer {
  name: string;
  container: string;
  namespace: string;
  pod: string;
  value: number;
  percent: number;
}

function Consumers({ title, consumers, format }: { title: string; consumers: unknown; format: (v: unknown) => string }) {
  const list = (Array.isArray(consumers) ? consumers : []).filter((c): c is Consumer => !!c && typeof c === 'object').slice(0, 8);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {list.length === 0 ? (
          <NoData height="h-32" />
        ) : (
          <ol>
            {list.map((c, i) => (
              <li key={`${String(c.name)}-${i}`} className="flex items-center gap-3 border-t border-border px-4 py-2">
                <span className="w-5 shrink-0 font-mono text-xs text-subtle">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{typeof c.container === 'string' && c.container ? c.container : DASH}</p>
                  <p className="truncate font-mono text-[11px] text-subtle">
                    {typeof c.namespace === 'string' ? c.namespace : DASH}/{typeof c.pod === 'string' ? c.pod : DASH}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="whitespace-nowrap font-mono text-[13px] tabular-nums">{format(c.value)}</p>
                  <p className="font-mono text-[11px] text-subtle">{formatPercentValue(c.percent)}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

/** Cluster resources and cost from OpenCost, as it stands now. */
export function OpenCostPanels() {
  const { data: current, isLoading } = useQuery(currentCostsQuery());
  const hourly = current?.hourly;

  const cpuByNamespace = topOf(current?.namespaces, (n) => n.name, (n) => n.allocated.cpuCores);
  const memoryByNamespace = topOf(current?.namespaces, (n) => n.name, (n) => n.allocated.memoryGiB);
  const costByNamespace = topOf(current?.namespaces, (n) => n.name, (n) => n.hourly);
  const utilization = [
    { name: 'CPU', value: percentOf(current?.allocated.cpuCores, current?.capacity.cpuCores), fill: CPU_FILL },
    { name: 'Memory', value: percentOf(current?.allocated.memoryGiB, current?.capacity.memoryGiB), fill: MEMORY_FILL },
  ];
  const costBreakdown = [
    { name: 'CPU', value: num(hourly?.cpu) },
    { name: 'Memory', value: num(hourly?.memory) },
    { name: 'GPU', value: num(hourly?.gpu) },
    { name: 'Storage', value: num(hourly?.storage) },
    { name: 'Load Balancer', value: num(hourly?.loadBalancer) },
    { name: 'Management', value: num(hourly?.management) },
  ]
    .map((d, i) => ({ ...d, fill: SERIES[i % SERIES.length] }))
    .filter((d) => d.value > 0);
  const topCPU = current?.topCPU.map((c) => ({ ...c, value: c.amount }));
  const topMemory = current?.topMemory.map((c) => ({ ...c, value: c.amount }));

  return (
    <div className="space-y-4">
      <StatStrip className="rounded-lg border">
        <StatTile
          label="Total CPU"
          loading={isLoading}
          value={formatCoresValue(current?.capacity.cpuCores)}
          detail={`${formatAmount(current?.allocated.cpuCores)} allocated`}
        />
        <StatTile
          label="Total memory"
          loading={isLoading}
          value={isFiniteNumber(current?.capacity.memoryGiB) ? `${formatAmount(current.capacity.memoryGiB)} GiB` : DASH}
          detail={`${formatAmount(current?.allocated.memoryGiB)} GiB allocated`}
        />
        <StatTile
          label="Workloads"
          loading={isLoading}
          value={`${formatCount(current?.pods)} pods`}
          detail={`${formatCount(current?.containers)} containers`}
        />
        <StatTile label="Monthly cost" loading={isLoading} value={formatCurrency(current?.perMonth)} detail={`${formatCurrency(hourly?.total)} / h`} />
      </StatStrip>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Resource utilization</CardTitle>
            <CardDescription>Current allocation against capacity</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <NoData>Loading…</NoData>
            ) : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <RadialBarChart cx="50%" cy="60%" innerRadius="35%" outerRadius="95%" data={utilization} startAngle={180} endAngle={0}>
                    <RadialBar dataKey="value" cornerRadius={6} background={{ fill: chartMutedFill }} />
                    <Tooltip formatter={(v) => [formatPercentValue(Number(v)), 'Utilization']} contentStyle={chartTooltipContentStyle} labelStyle={chartTooltipLabelStyle} cursor={{ fill: chartCursorFill }} />
                  </RadialBarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="mt-2 grid grid-cols-2 gap-3">
              {utilization.map((u) => (
                <div key={u.name} className="rounded-md border border-border bg-muted/40 px-3 py-2">
                  <Eyebrow className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm" style={{ background: u.fill }} /> {u.name}
                  </Eyebrow>
                  <p className="mt-0.5 font-mono text-lg tabular-nums">{formatPercentValue(u.value)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cost breakdown</CardTitle>
            <CardDescription>Hourly cost by resource type</CardDescription>
          </CardHeader>
          <CardContent>
            {costBreakdown.length > 0 ? (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={costBreakdown} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value" stroke="var(--color-card)">
                      {costBreakdown.map((entry, index) => (
                        <Cell key={index} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatCurrency(Number(v))} contentStyle={chartTooltipContentStyle} labelStyle={chartTooltipLabelStyle} cursor={{ fill: chartCursorFill }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <NoData>{isLoading ? 'Loading…' : 'No cost data available'}</NoData>
            )}
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(
                [
                  ['Hourly', hourly?.total],
                  ['Daily', hourly ? hourly.total * 24 : undefined],
                  ['Monthly', current?.perMonth],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-md border border-border bg-muted/40 px-3 py-2 text-center">
                  <Eyebrow>{label}</Eyebrow>
                  <p className="mt-0.5 whitespace-nowrap font-mono text-sm tabular-nums">{formatCurrency(value)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="cpu" className="space-y-3">
        <TabsList>
          <TabsTrigger value="cpu">CPU by namespace</TabsTrigger>
          <TabsTrigger value="memory">Memory by namespace</TabsTrigger>
          <TabsTrigger value="top-consumers">Top consumers</TabsTrigger>
          <TabsTrigger value="cost-by-ns">Cost by namespace</TabsTrigger>
        </TabsList>
        <TabsContent value="cpu">
          <Card>
            <CardHeader>
              <CardTitle>CPU allocation by namespace</CardTitle>
              <CardDescription>CPU cores allocated to each namespace</CardDescription>
            </CardHeader>
            <CardContent>
              <NamespaceBars data={cpuByNamespace} format={formatCoresValue} label="CPU" />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="memory">
          <Card>
            <CardHeader>
              <CardTitle>Memory allocation by namespace</CardTitle>
              <CardDescription>Memory allocated to each namespace</CardDescription>
            </CardHeader>
            <CardContent>
              <NamespaceBars data={memoryByNamespace} format={(v) => `${formatAmount(v)} GiB`} label="Memory" />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="top-consumers">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Consumers title="Top CPU consumers" consumers={topCPU} format={formatCoresValue} />
            <Consumers title="Top memory consumers" consumers={topMemory} format={(v) => `${formatAmount(isFiniteNumber(v) ? v : undefined)} GiB`} />
          </div>
        </TabsContent>
        <TabsContent value="cost-by-ns">
          <Card>
            <CardHeader>
              <CardTitle>Estimated hourly cost by namespace</CardTitle>
              <CardDescription>Cost distribution across namespaces based on resource allocation</CardDescription>
            </CardHeader>
            <CardContent>
              <NamespaceBars data={costByNamespace} format={formatCurrency} label="Hourly cost" />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {current && current.nodes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Node costs</CardTitle>
            <CardDescription>Hourly costs per node</CardDescription>
          </CardHeader>
          <CardContent className="p-0"><Scroller>
            <table className="w-full text-[13px]">
              <thead className="bg-panel">
                <tr className="border-y border-border text-[10.5px] uppercase tracking-wider text-subtle">
                  <th className="px-4 py-2 text-left font-semibold">Node</th>
                  <th className="px-4 py-2 text-right font-semibold">Total / h</th>
                  <th className="px-4 py-2 text-right font-semibold">CPU capacity</th>
                  <th className="px-4 py-2 text-right font-semibold">Memory capacity</th>
                  <th className="px-4 py-2 text-right font-semibold">GPUs</th>
                </tr>
              </thead>
              <tbody>
                {current.nodes.map((node, i) => (
                  <tr key={`${node.name}-${i}`} className="border-b border-border/70 last:border-0 hover:bg-muted/50">
                    <td className="max-w-[20rem] truncate px-4 py-2 font-mono text-xs">{node.name || DASH}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-mono font-medium tabular-nums">{formatCurrency(node.hourly)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums">{formatCoresValue(node.capacity.cpuCores)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums">{formatAmount(node.capacity.memoryGiB)} GiB</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">{formatCount(node.capacity.gpus)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroller></CardContent>
        </Card>
      )}
    </div>
  );
}
