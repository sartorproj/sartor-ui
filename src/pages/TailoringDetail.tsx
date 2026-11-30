import { useQuery } from '@tanstack/react-query';
import { useParams, Link } from 'react-router';
import { apiClient, ForecastUnavailableError, tailoringMetricsTarget } from '../lib/api';
import type { Tailoring, FitProfile, TailoringMetricsTarget } from '../lib/api';
import { Scissors, AlertCircle, CheckCircle, XCircle, Clock, ExternalLink, Activity, Pause } from 'lucide-react';
import { MetricsChart, type MetricsChartProps, type ResourceLine, type TimeSeriesDataPoint } from '@/components/MetricsChart';
import { hasPercentileBounds, percentileBounds, type PercentileBounds } from '@/lib/metricsChart';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Field, PageBody, PageHeader, PageLoading, Pill } from '@/components/ops';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { ScalingSection } from '@/components/ScalingSection';
import { formatMemory, parseCPU, parseMemory } from '@/lib/quantity';
import * as React from 'react';

const PERCENTILE_STRATEGY = 'percentile';

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

type ContainerResourceChartProps = Omit<MetricsChartProps, 'forecast'> & {
  target: TailoringMetricsTarget;
  containerName: string;
  timeRange: string;
};

/** A container's chart with an on-demand forecast for its current time range. */
function ContainerResourceChart({ target, containerName, timeRange, ...chartProps }: ContainerResourceChartProps) {
  const [forecastEnabled, setForecastEnabled] = React.useState(false);
  const { resourceType } = chartProps;
  const forecastQuery = useQuery({
    queryKey: ['prometheus-forecast', target.namespace, target.name, target.cluster, target.kind, containerName, resourceType, timeRange],
    queryFn: () =>
      apiClient.getPrometheusForecast(target.namespace, target.name, containerName, resourceType, timeRange, target),
    enabled: forecastEnabled,
    retry: false,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return (
    <MetricsChart
      {...chartProps}
      defaultTimeRange={timeRange}
      forecast={{
        enabled: forecastEnabled,
        onToggle: setForecastEnabled,
        loading: forecastQuery.isLoading,
        data: forecastQuery.data,
        error: forecastQuery.error ? errorMessage(forecastQuery.error) : undefined,
        unavailable: forecastQuery.error instanceof ForecastUnavailableError,
      }}
    />
  );
}

export default function TailoringDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();
  const [cpuTimeRange, setCpuTimeRange] = React.useState('1h');
  const [memoryTimeRange, setMemoryTimeRange] = React.useState('1h');

  const { data: tailoring, isLoading, error } = useQuery<Tailoring>({
    queryKey: ['tailoring', namespace, name],
    queryFn: () => apiClient.getTailoring(namespace!, name!),
    enabled: !!namespace && !!name,
  });

  // Fetch FitProfile to get strategy parameters for lines
  const fitProfileName = tailoring?.spec?.fitProfileRef?.name;
  const fitProfileNamespace = tailoring?.spec?.fitProfileRef?.namespace || tailoring?.metadata?.namespace || 'default';
  const { data: fitProfile, error: fitProfileError } = useQuery<FitProfile>({
    queryKey: ['fitprofile', fitProfileNamespace, fitProfileName],
    queryFn: () => apiClient.getFitProfile(fitProfileNamespace, fitProfileName!),
    enabled: !!fitProfileName,
  });

  // Fetch time series metrics for all containers
  const containerNames = tailoring?.status.lastAnalysis?.containers?.map(c => c.name) || [];
  
  // CPU metrics query
  const { data: cpuMetricsData } = useQuery({
    queryKey: ['prometheus-cpu-metrics', namespace, name, containerNames.join(','), cpuTimeRange],
    queryFn: async () => {
      if (!tailoring || !containerNames.length) return {};
      const results: Record<string, Array<{ timestamp: number; value: number; pod?: string }>> = {};
      const target = tailoringMetricsTarget(tailoring);
      
      for (const containerName of containerNames) {
        try {
          const data = await apiClient.getPrometheusMetrics(
            target.namespace,
            target.name,
            containerName,
            'cpu',
            cpuTimeRange,
            target
          );
          results[containerName] = data;
        } catch (err) {
          console.error(`Failed to fetch CPU metrics for ${containerName}:`, err);
          results[containerName] = [];
        }
      }
      return results;
    },
    enabled: !!tailoring && containerNames.length > 0,
    refetchInterval: 60000,
  });

  // Memory metrics query
  const { data: memoryMetricsData } = useQuery({
    queryKey: ['prometheus-memory-metrics', namespace, name, containerNames.join(','), memoryTimeRange],
    queryFn: async () => {
      if (!tailoring || !containerNames.length) return {};
      const results: Record<string, Array<{ timestamp: number; value: number; pod?: string }>> = {};
      const target = tailoringMetricsTarget(tailoring);
      
      for (const containerName of containerNames) {
        try {
          const data = await apiClient.getPrometheusMetrics(
            target.namespace,
            target.name,
            containerName,
            'memory',
            memoryTimeRange,
            target
          );
          results[containerName] = data;
        } catch (err) {
          console.error(`Failed to fetch Memory metrics for ${containerName}:`, err);
          results[containerName] = [];
        }
      }
      return results;
    },
    enabled: !!tailoring && containerNames.length > 0,
    refetchInterval: 60000,
  });

  // Helper to get resource lines for charts based on container and FitProfile
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getResourceLines = (container: any, resourceType: 'cpu' | 'memory'): ResourceLine[] => {
    const lines: ResourceLine[] = [];
    
    // Current request
    const currentRequest = resourceType === 'cpu'
      ? container.current?.requests?.cpu
      : container.current?.requests?.memory;
    if (currentRequest) {
      const value = resourceType === 'cpu' ? parseCPU(currentRequest) : parseMemory(currentRequest);
      if (value > 0) {
        lines.push({
          name: 'Current Request',
          value,
          color: 'hsl(45 90% 50%)',  // Yellow/gold
          type: 'request',
          dashed: true,
        });
      }
    }

    // Current limit
    const currentLimit = resourceType === 'cpu'
      ? container.current?.limits?.cpu
      : container.current?.limits?.memory;
    if (currentLimit) {
      const value = resourceType === 'cpu' ? parseCPU(currentLimit) : parseMemory(currentLimit);
      if (value > 0) {
        lines.push({
          name: 'Current Limit',
          value,
          color: 'hsl(0 70% 50%)',  // Red
          type: 'limit',
          dashed: true,
        });
      }
    }

    // Recommended request
    const recommendedRequest = resourceType === 'cpu'
      ? container.recommended?.requests?.cpu
      : container.recommended?.requests?.memory;
    if (recommendedRequest) {
      const value = resourceType === 'cpu' ? parseCPU(recommendedRequest) : parseMemory(recommendedRequest);
      if (value > 0) {
        lines.push({
          name: 'Recommended Request',
          value,
          color: 'hsl(160 60% 45%)',  // Teal
          type: 'recommended',
        });
      }
    }

    // Recommended limit
    const recommendedLimit = resourceType === 'cpu'
      ? container.recommended?.limits?.cpu
      : container.recommended?.limits?.memory;
    if (recommendedLimit) {
      const value = resourceType === 'cpu' ? parseCPU(recommendedLimit) : parseMemory(recommendedLimit);
      if (value > 0) {
        lines.push({
          name: 'Recommended Limit',
          value,
          color: 'hsl(280 65% 60%)',  // Purple
          type: 'recommended',
        });
      }
    }

    return lines;
  };

  const crumbs = [{ label: 'Tailorings', to: '/tailorings' }, { label: namespace ?? '' }, { label: name ?? '' }];

  if (isLoading) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageLoading label="Loading Tailoring" />
      </>
    );
  }

  if (error || !tailoring) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <PageBody>
          <EmptyState icon={<AlertCircle className="text-bad" />} title="Tailoring Not Found">
            {error instanceof Error ? error.message : 'The requested tailoring could not be found'}
            <div className="mt-3">
              <Link to="/tailorings" className="text-primary hover:underline">
                Back to Tailorings
              </Link>
            </div>
          </EmptyState>
        </PageBody>
      </>
    );
  }

  // Prepare table data for recommendations
  const tableData = tailoring.status.lastAnalysis?.containers?.flatMap((container) => {
    const rows: Array<{
      container: string;
      resource: string;
      current: string;
      recommended: string;
    }> = [];
    
    if (container.current?.requests?.cpu || container.recommended?.requests?.cpu) {
      rows.push({
        container: container.name,
        resource: 'CPU Request',
        current: container.current?.requests?.cpu || '-',
        recommended: container.recommended?.requests?.cpu || '-',
      });
    }
    if (container.current?.requests?.memory || container.recommended?.requests?.memory) {
      rows.push({
        container: container.name,
        resource: 'Memory Request',
        current: formatMemory(container.current?.requests?.memory),
        recommended: formatMemory(container.recommended?.requests?.memory),
      });
    }
    if (container.current?.limits?.cpu || container.recommended?.limits?.cpu) {
      rows.push({
        container: container.name,
        resource: 'CPU Limit',
        current: container.current?.limits?.cpu || '-',
        recommended: container.recommended?.limits?.cpu || '-',
      });
    }
    if (container.current?.limits?.memory || container.recommended?.limits?.memory) {
      rows.push({
        container: container.name,
        resource: 'Memory Limit',
        current: formatMemory(container.current?.limits?.memory),
        recommended: formatMemory(container.recommended?.limits?.memory),
      });
    }
    
    return rows;
  }) || [];

  const metricsTarget = tailoringMetricsTarget(tailoring);
  const isPercentile = fitProfile?.spec?.strategy?.trim().toLowerCase() === PERCENTILE_STRATEGY;
  const boundsFor = (
    container: NonNullable<NonNullable<Tailoring['status']['lastAnalysis']>['containers']>[number],
    resourceType: 'cpu' | 'memory'
  ): { bounds?: PercentileBounds; error?: string } => {
    const bounds = percentileBounds(container, resourceType);
    if (!hasPercentileBounds(bounds)) return {};
    if (isPercentile) return { bounds };
    // Without the FitProfile the strategy is unknown, so say why the bounds are missing.
    if (fitProfileError) {
      return { error: `Observed percentile bounds unavailable: could not load FitProfile: ${errorMessage(fitProfileError)}` };
    }
    return {};
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Tailorings', to: '/tailorings' }, { label: tailoring.metadata.namespace }, { label: tailoring.metadata.name }]}
        actions={
          tailoring.spec.paused ? (
            <Pill tone="warn">
              <Pause /> Paused
            </Pill>
          ) : undefined
        }
      />
      <PageBody>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Target</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <dl>
              <Field label="Kind">{tailoring.spec.target.kind}</Field>
              <Field label="Name">
                <span className="font-mono text-xs">{tailoring.spec.target.name}</span>
              </Field>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Configuration</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <dl>
              <Field label="Fit Profile">{tailoring.spec.fitProfileRef.name}</Field>
              <Field label="Paused">{tailoring.spec.paused ? 'Yes' : 'No'}</Field>
              {fitProfile?.spec?.strategy && <Field label="Strategy">{fitProfile.spec.strategy}</Field>}
            </dl>
          </CardContent>
        </Card>
      </div>

      {tailoring.status.lastAnalysis && tableData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recommendations</CardTitle>
            <CardDescription>Current vs Recommended Resources</CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              data={tableData}
              columns={[
                {
                  key: 'container',
                  label: 'Container',
                  sortable: true,
                },
                {
                  key: 'resource',
                  label: 'Resource',
                  sortable: true,
                },
                {
                  key: 'current',
                  label: 'Current',
                  sortable: true,
                },
                {
                  key: 'recommended',
                  label: 'Recommended',
                  sortable: true,
                  render: (row) => (
                    <span className="font-mono font-medium text-foreground">{row.recommended}</span>
                  ),
                },
              ] as TableColumn<typeof tableData[0]>[]}
              searchPlaceholder="Search recommendations..."
            />
          </CardContent>
        </Card>
      )}

      <ScalingSection status={tailoring.status} />

      {!tailoring.status.lastAnalysis && (
        <EmptyState icon={<Scissors />} title="No Analysis Available">
          Recommendations will appear here once the controller has analyzed this workload.
        </EmptyState>
      )}

      {/* PR Status */}
      {tailoring.status.prState && (
        <Card>
          <CardHeader>
            <CardTitle>PR Status</CardTitle>
            <CardDescription>Git PR information for this tailoring</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <dl>
              <Field label="PR State">
                {tailoring.status.prState === 'merged' && (
                  <Pill tone="good">
                    <CheckCircle />
                    Merged
                  </Pill>
                )}
                {tailoring.status.prState === 'open' && (
                  <Pill tone="info">
                    <Clock />
                    Open
                  </Pill>
                )}
                {tailoring.status.prState === 'closed' && (
                  <Pill tone="bad">
                    <XCircle />
                    Closed
                  </Pill>
                )}
                {!['merged', 'open', 'closed'].includes(tailoring.status.prState) && <Pill>{tailoring.status.prState}</Pill>}
              </Field>
              {tailoring.status.prUrl && (
                <Field label="PR URL">
                  <a
                    href={tailoring.status.prUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View PR
                  </a>
                </Field>
              )}
              {tailoring.status.prNumber && (
                <Field label="PR Number">
                  <span className="font-mono">#{tailoring.status.prNumber}</span>
                </Field>
              )}
              {tailoring.status.branchName && (
                <Field label="Branch">
                  <span className="font-mono text-xs">{tailoring.status.branchName}</span>
                </Field>
              )}
            </dl>
          </CardContent>
        </Card>
      )}

      {/* Resource Charts */}
      {tailoring.status.lastAnalysis && tailoring.status.lastAnalysis.containers && tailoring.status.lastAnalysis.containers.length > 0 && (
        <div className="space-y-6">
          {tailoring.status.lastAnalysis.containers.map((container) => {
            // Time series data (may be empty if Prometheus not connected)
            const cpuTimeSeries: TimeSeriesDataPoint[] = (cpuMetricsData?.[container.name] || []).map(p => ({
              timestamp: p.timestamp,
              value: p.value,
              pod: p.pod,
            }));

            const memoryTimeSeries: TimeSeriesDataPoint[] = (memoryMetricsData?.[container.name] || []).map(p => ({
              timestamp: p.timestamp,
              value: p.value,
              pod: p.pod,
            }));

            // Resource lines (always available from analysis)
            const cpuResourceLines = getResourceLines(container, 'cpu');
            const memoryResourceLines = getResourceLines(container, 'memory');
            const cpuBounds = boundsFor(container, 'cpu');
            const memoryBounds = boundsFor(container, 'memory');

            // Check if we have any data to show
            const hasCPUData = cpuResourceLines.length > 0 || hasPercentileBounds(cpuBounds.bounds);
            const hasMemoryData = memoryResourceLines.length > 0 || hasPercentileBounds(memoryBounds.bounds);
            const hasPrometheusData = cpuTimeSeries.length > 0 || memoryTimeSeries.length > 0;

            if (!hasCPUData && !hasMemoryData && !cpuBounds.error && !memoryBounds.error) return null;

            return (
              <div key={container.name} className="space-y-4">
                {/* Container header */}
                <div className="flex items-center gap-2 border-b border-border pb-2">
                  <Activity className="h-4 w-4 text-primary" />
                  <div>
                    <h3 className="text-sm font-semibold">
                      Container: <span className="font-mono">{container.name}</span>
                    </h3>
                    <p className="text-[11px] text-subtle">
                      {hasPrometheusData 
                        ? 'Live metrics from Prometheus' 
                        : 'Prometheus data not available - showing resource limits only'}
                    </p>
                  </div>
                </div>
                
                {/* Charts - one per row for better visibility */}
                <div className="space-y-4">
                  {/* CPU Chart */}
                  {(hasCPUData || cpuBounds.error) && (
                    <ContainerResourceChart
                      target={metricsTarget}
                      containerName={container.name}
                      timeRange={cpuTimeRange}
                      title="CPU Usage & Limits"
                      description={`CPU metrics for ${container.name}`}
                      timeSeriesData={cpuTimeSeries}
                      resourceLines={cpuResourceLines}
                      percentileBounds={cpuBounds.bounds}
                      percentileBoundsError={cpuBounds.error}
                      resourceType="cpu"
                      height={400}
                      showTimeRangeSelector={true}
                      onTimeRangeChange={setCpuTimeRange}
                      showPerPodToggle={cpuTimeSeries.length > 0}
                    />
                  )}

                  {/* Memory Chart */}
                  {(hasMemoryData || memoryBounds.error) && (
                    <ContainerResourceChart
                      target={metricsTarget}
                      containerName={container.name}
                      timeRange={memoryTimeRange}
                      title="Memory Usage & Limits"
                      description={`Memory metrics for ${container.name}`}
                      timeSeriesData={memoryTimeSeries}
                      resourceLines={memoryResourceLines}
                      percentileBounds={memoryBounds.bounds}
                      percentileBoundsError={memoryBounds.error}
                      resourceType="memory"
                      height={400}
                      showTimeRangeSelector={true}
                      onTimeRangeChange={setMemoryTimeRange}
                      showPerPodToggle={memoryTimeSeries.length > 0}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      </PageBody>
    </>
  );
}
