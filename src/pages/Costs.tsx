import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { chartAxisStroke, chartAxisTick, chartCursorFill, chartGridStroke, chartTooltipContentStyle, chartTooltipLabelStyle } from '../lib/chartTheme';
import { AlertCircle, CheckCircle, DollarSign, Layers, Server, TrendingDown } from 'lucide-react';
import { Scroller } from '@/components/Scroller';
import { ErrorNote } from '@/components/AnalyticsNotes';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, PageBody, PageHeader, Pill, StatStrip, StatTile, type PillTone } from '@/components/ops';
import { DASH, displayText, formatUsd, isFiniteNumber } from '@/lib/format';
import { isProblem, type Schemas } from '@/lib/v2/client';
import { costsQuery } from '@/lib/v2/queries';
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Legend } from 'recharts';

const TIME_WINDOWS = [
  { value: '1d', label: 'Last 24 Hours' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'lastweek', label: 'Last Week' },
  { value: 'lastmonth', label: 'Last Month' },
];

const COST_COLORS = {
  cpu: 'var(--color-chart-1)',
  memory: 'var(--color-chart-2)',
  gpu: 'var(--color-chart-3)',
  storage: 'var(--color-chart-4)',
  network: 'var(--color-chart-5)',
  loadBalancer: 'var(--color-vpa)',
  shared: 'var(--color-muted-foreground)',
  external: 'var(--color-keda)',
};

const formatCurrency = (value: unknown) => formatUsd(value);

function formatPercent(value: unknown): string {
  return isFiniteNumber(value) ? `${(value * 100).toFixed(1)}%` : DASH;
}

function efficiencyTone(value: unknown): PillTone {
  if (!isFiniteNumber(value)) return 'neutral';
  return value >= 0.7 ? 'good' : value >= 0.4 ? 'warn' : 'bad';
}

function EfficiencyPill({ value }: { value: unknown }) {
  return (
    <Pill tone={efficiencyTone(value)} className="font-mono">
      {formatPercent(value)}
    </Pill>
  );
}

const th = 'h-8 whitespace-nowrap px-3 text-[10.5px] font-semibold uppercase tracking-wider text-subtle';
const td = 'whitespace-nowrap px-3 py-2';

function Header({ actions }: { actions?: ReactNode }) {
  return <PageHeader crumbs={[{ label: 'Costs' }]} description="Kubernetes cost visibility powered by OpenCost" actions={actions} />;
}

type Amounts = Schemas['CostAmounts'];

export default function Costs() {
  const [timeWindow, setTimeWindow] = useState('7d');
  const [selectedNamespace, setSelectedNamespace] = useState<string | null>(null);

  const costsQ = useQuery(costsQuery(timeWindow, 'namespace'));
  const controllersQ = useQuery({ ...costsQuery(timeWindow, 'controller', selectedNamespace ? [selectedNamespace] : []), enabled: !!costsQ.data });
  const summary: Amounts | undefined = costsQ.data?.totals;
  const namespaceItems = (costsQ.data?.items ?? []).filter((item) => item.name !== '__unallocated__');
  const controllerItems = (controllersQ.data?.items ?? []).filter((item) => item.name !== '__unallocated__');

  const windowSelect = (
    <Select value={timeWindow} onValueChange={setTimeWindow}>
      <SelectTrigger aria-label="Time window" className="h-8 w-[160px] text-xs">
        <SelectValue placeholder="Select time window" />
      </SelectTrigger>
      <SelectContent>
        {TIME_WINDOWS.map((window) => (
          <SelectItem key={window.value} value={window.value}>
            {window.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  if (!costsQ.data && costsQ.error) {
    return (
      <>
        <Header actions={windowSelect} />
        <PageBody>
          {isProblem(costsQ.error, 'opencost_not_found') ? (
            <div role="alert" className="flex items-start gap-3 rounded-md border border-warn/30 bg-warn/10 px-4 py-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              <div className="min-w-0 text-[13px]">
                <h3 className="font-semibold text-warn">OpenCost Integration Not Available</h3>
                <p className="mt-1 text-foreground [overflow-wrap:anywhere]">OpenCost integration is not enabled. Configure it in your Atelier resource.</p>
                <div className="mt-3 text-muted-foreground">
                  <p className="font-medium text-foreground">To enable OpenCost:</p>
                  <ol className="mt-1.5 list-inside list-decimal space-y-1">
                    <li>Install OpenCost in your cluster</li>
                    <li>Update your Atelier resource with OpenCost configuration</li>
                    <li>
                      Set <code className="rounded bg-muted px-1 font-mono text-xs text-foreground">spec.opencost.enabled: true</code>
                    </li>
                    <li>
                      Set <code className="rounded bg-muted px-1 font-mono text-xs text-foreground">spec.opencost.url</code> to your OpenCost service URL
                    </li>
                  </ol>
                </div>
              </div>
            </div>
          ) : isProblem(costsQ.error, 'forbidden') ? (
            <EmptyState icon={<DollarSign />} title="You may not read the costs">
              OpenCost names clusters in its own way, so its costs can be of any cluster. They need a role for all clusters and namespaces.
            </EmptyState>
          ) : (
            <ErrorNote error={costsQ.error} onRetry={costsQ.refetch} what="the costs" />
          )}
        </PageBody>
      </>
    );
  }

  const costBreakdownData = summary
    ? [
        { name: 'CPU', value: summary.cpu, color: COST_COLORS.cpu },
        { name: 'Memory', value: summary.memory, color: COST_COLORS.memory },
        { name: 'GPU', value: summary.gpu, color: COST_COLORS.gpu },
        { name: 'Storage', value: summary.storage, color: COST_COLORS.storage },
        { name: 'Network', value: summary.network, color: COST_COLORS.network },
        { name: 'Load Balancer', value: summary.loadBalancer, color: COST_COLORS.loadBalancer },
        { name: 'Shared', value: summary.shared, color: COST_COLORS.shared },
        { name: 'External', value: summary.external, color: COST_COLORS.external },
      ].filter((item) => item.value > 0)
    : [];

  const namespaceCostData = namespaceItems.slice(0, 10).map((ns) => ({
    name: displayText(ns.name || ns.namespace, 'Unknown'),
    cost: ns.costs.total,
    cpuCost: ns.costs.cpu,
    memoryCost: ns.costs.memory,
    efficiency: ns.costs.efficiency,
  }));

  const statTiles = [
    { title: 'Total Cost', value: formatCurrency(summary?.total), detail: undefined },
    { title: 'CPU Cost', value: formatCurrency(summary?.cpu), detail: `${formatPercent(summary?.cpuEfficiency)} efficiency` },
    { title: 'Memory Cost', value: formatCurrency(summary?.memory), detail: `${formatPercent(summary?.memoryEfficiency)} efficiency` },
    { title: 'Storage Cost', value: formatCurrency(summary?.storage), detail: undefined },
    { title: 'Network Cost', value: formatCurrency(summary?.network), detail: undefined },
    { title: 'Overall Efficiency', value: formatPercent(summary?.efficiency), detail: undefined },
  ];

  return (
    <>
      <Header
        actions={
          <>
            {costsQ.data ? (
              <Pill tone="good">
                <CheckCircle />
                OpenCost Connected
              </Pill>
            ) : costsQ.error ? (
              <Pill tone="bad">
                <AlertCircle />
                Disconnected
              </Pill>
            ) : null}
            {windowSelect}
          </>
        }
      />
      <StatStrip>
        {statTiles.map((stat) => (
          <StatTile key={stat.title} label={stat.title} loading={costsQ.isLoading} value={stat.value} detail={stat.detail} />
        ))}
      </StatStrip>
      <PageBody>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-subtle" />
                Cost Breakdown by Type
              </CardTitle>
              <CardDescription>Distribution of costs across resource types</CardDescription>
            </CardHeader>
            <CardContent>
              {costBreakdownData.length > 0 ? (
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={costBreakdownData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={2}
                        dataKey="value"
                        label={({ name, value }) => `${name}: ${formatCurrency(value)}`}
                        labelLine={false}
                        stroke="var(--color-card)"
                      >
                        {costBreakdownData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatCurrency(Number(value))} contentStyle={chartTooltipContentStyle} labelStyle={chartTooltipLabelStyle} cursor={{ fill: chartCursorFill }} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-[300px] items-center justify-center text-[13px] text-subtle">No cost data available</div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-subtle" />
                Top Namespaces by Cost
              </CardTitle>
              <CardDescription>Top 10 most expensive namespaces</CardDescription>
            </CardHeader>
            <CardContent>
              {namespaceCostData.length > 0 ? (
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={namespaceCostData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                      <XAxis type="number" tickFormatter={(value) => formatCurrency(value)} tick={chartAxisTick} stroke={chartAxisStroke} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={120}
                        tickFormatter={(value: string) => (value.length > 18 ? `${value.slice(0, 17)}…` : value)}
                        tick={chartAxisTick}
                        stroke={chartAxisStroke}
                      />
                      <Tooltip
                        formatter={(value, name) => [formatCurrency(Number(value)), name === 'cpuCost' ? 'CPU' : name === 'memoryCost' ? 'Memory' : 'Total']}
                        contentStyle={chartTooltipContentStyle}
                        labelStyle={chartTooltipLabelStyle}
                        cursor={{ fill: chartCursorFill }}
                      />
                      <Bar dataKey="cpuCost" stackId="a" fill={COST_COLORS.cpu} name="CPU" />
                      <Bar dataKey="memoryCost" stackId="a" fill={COST_COLORS.memory} name="Memory" />
                      <Legend />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-[300px] items-center justify-center text-[13px] text-subtle">No namespace data available</div>
              )}
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="namespaces" className="space-y-4">
          <TabsList>
            <TabsTrigger value="namespaces" className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5" />
              Namespaces
            </TabsTrigger>
            <TabsTrigger value="workloads" className="flex items-center gap-2">
              <Server className="h-3.5 w-3.5" />
              Workloads
            </TabsTrigger>
          </TabsList>

          <TabsContent value="namespaces">
            <Card>
              <CardHeader>
                <CardTitle>Namespace Cost Details</CardTitle>
                <CardDescription>Detailed breakdown of costs per namespace</CardDescription>
              </CardHeader>
              <CardContent>
                <Scroller className="rounded-md border border-border">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-border bg-panel">
                        <th className={`${th} text-left`}>Namespace</th>
                        <th className={`${th} text-right`}>Total Cost</th>
                        <th className={`${th} text-right`}>CPU Cost</th>
                        <th className={`${th} text-right`}>Memory Cost</th>
                        <th className={`${th} text-right`}>Storage Cost</th>
                        <th className={`${th} text-right`}>Network Cost</th>
                        <th className={`${th} text-right`}>Efficiency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {namespaceItems.map((ns, index) => (
                        <tr key={ns.name || index} className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/50">
                          <td className={`${td} max-w-[18rem] truncate font-medium`}>{displayText(ns.name || ns.namespace, 'Unknown')}</td>
                          <td className={`${td} text-right font-mono tabular-nums`}>{formatCurrency(ns.costs.total)}</td>
                          <td className={`${td} text-right font-mono tabular-nums text-muted-foreground`}>{formatCurrency(ns.costs.cpu)}</td>
                          <td className={`${td} text-right font-mono tabular-nums text-muted-foreground`}>{formatCurrency(ns.costs.memory)}</td>
                          <td className={`${td} text-right font-mono tabular-nums text-muted-foreground`}>{formatCurrency(ns.costs.storage)}</td>
                          <td className={`${td} text-right font-mono tabular-nums text-muted-foreground`}>{formatCurrency(ns.costs.network)}</td>
                          <td className={`${td} text-right`}>
                            <EfficiencyPill value={ns.costs.efficiency} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {namespaceItems.length === 0 && costsQ.data && <div className="py-8 text-center text-[13px] text-subtle">No namespace cost data available</div>}
                </Scroller>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="workloads">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Workload Cost Details</CardTitle>
                    <CardDescription>Detailed breakdown of costs per workload (controller)</CardDescription>
                  </div>
                  <Select value={selectedNamespace || 'all'} onValueChange={(v) => setSelectedNamespace(v === 'all' ? null : v)}>
                    <SelectTrigger aria-label="Namespace" className="h-8 w-[200px] text-xs">
                      <SelectValue placeholder="Filter by namespace" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Namespaces</SelectItem>
                      {[...new Set(namespaceItems.map((ns) => ns.name).filter((value) => value.trim() !== ''))]
                        .sort((a, b) => a.localeCompare(b))
                        .map((value) => (
                          <SelectItem key={value} value={value}>
                            {value}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                <Scroller className="rounded-md border border-border">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-border bg-panel">
                        <th className={`${th} text-left`}>Workload</th>
                        <th className={`${th} text-left`}>Namespace</th>
                        <th className={`${th} text-left`}>Kind</th>
                        <th className={`${th} text-right`}>Total Cost</th>
                        <th className={`${th} text-right`}>CPU Cost</th>
                        <th className={`${th} text-right`}>Memory Cost</th>
                        <th className={`${th} text-right`}>CPU Eff.</th>
                        <th className={`${th} text-right`}>RAM Eff.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {controllerItems.slice(0, 50).map((ctrl, index) => (
                        <tr key={`${ctrl.namespace}-${ctrl.name}-${index}`} className="border-b border-border/60 transition-colors last:border-0 hover:bg-muted/50">
                          <td className={`${td} max-w-[18rem] truncate font-medium`}>{displayText(ctrl.name, 'Unknown')}</td>
                          <td className={`${td} max-w-[13rem] truncate font-mono text-xs text-muted-foreground`}>{displayText(ctrl.namespace, 'N/A')}</td>
                          <td className={`${td} text-xs text-subtle`}>{displayText(ctrl.kind ? ctrl.kind.charAt(0).toUpperCase() + ctrl.kind.slice(1) : undefined, 'Unknown')}</td>
                          <td className={`${td} text-right font-mono font-medium tabular-nums`}>{formatCurrency(ctrl.costs.total)}</td>
                          <td className={`${td} text-right font-mono tabular-nums text-muted-foreground`}>{formatCurrency(ctrl.costs.cpu)}</td>
                          <td className={`${td} text-right font-mono tabular-nums text-muted-foreground`}>{formatCurrency(ctrl.costs.memory)}</td>
                          <td className={`${td} text-right`}>
                            <EfficiencyPill value={ctrl.costs.cpuEfficiency} />
                          </td>
                          <td className={`${td} text-right`}>
                            <EfficiencyPill value={ctrl.costs.memoryEfficiency} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {controllerItems.length === 0 && controllersQ.data && <div className="py-8 text-center text-[13px] text-subtle">No workload cost data available</div>}
                </Scroller>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {summary && isFiniteNumber(summary.efficiency) && summary.efficiency < 0.5 && (
          <div role="status" className="flex items-start gap-3 rounded-md border border-warn/30 bg-warn/10 px-4 py-3 text-[13px]">
            <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
            <div className="min-w-0">
              <h2 className="font-semibold text-warn">Resource Efficiency Alert</h2>
              <p className="mt-1 text-foreground">
                Your overall resource efficiency is {formatPercent(summary.efficiency)}, which is below the recommended 50% threshold. Consider using Sartor&apos;s Tailoring resources to optimize your
                workloads and reduce costs.
              </p>
              <div className="mt-2 flex flex-wrap gap-4 font-mono text-xs">
                <div>
                  <span className="text-subtle">CPU Efficiency:</span> <span className="text-foreground">{formatPercent(summary.cpuEfficiency)}</span>
                </div>
                <div>
                  <span className="text-subtle">Memory Efficiency:</span> <span className="text-foreground">{formatPercent(summary.memoryEfficiency)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
