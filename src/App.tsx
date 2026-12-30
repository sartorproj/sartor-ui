import { BrowserRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './components/ThemeProvider';
import Layout from './components/Layout';
import { OwnClusterPage } from './components/OwnClusterPage';
import { ServerGate } from './components/ServerGate';
import { ServerProvider } from './components/ServerProvider';
import Dashboard from './pages/Dashboard';
import Tailorings from './pages/Tailorings';
import TailoringDetail from './pages/TailoringDetail';
import TailoringRedirect from './pages/TailoringRedirect';
import Clusters from './pages/Clusters';
import NotFound from './pages/NotFound';
import FitProfiles from './pages/FitProfiles';
import FitProfileDetail from './pages/FitProfileDetail';
import Atelier from './pages/Atelier';
import YAMLGenerator from './pages/YAMLGenerator';
import Costs from './pages/Costs';
import Analytics from './pages/Analytics';
import Discovery from './pages/Discovery';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function App() {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="sartor-ui-theme">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ServerProvider>
            <Layout>
              <ServerGate>
                <Routes>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/clusters" element={<Clusters />} />
                  <Route path="/clusters/:cluster/namespaces/:namespace/workloads/:kind/:name" element={<TailoringDetail />} />
                  <Route path="/clusters/:cluster/tailorings/:namespace/:name" element={<TailoringRedirect />} />
                  <Route path="/tailorings" element={<Tailorings />} />
                  <Route path="/tailorings/:namespace/:name" element={<TailoringRedirect />} />
                  <Route path="/fitprofiles" element={<OwnClusterPage title="Fit Profiles"><FitProfiles /></OwnClusterPage>} />
                  <Route path="/fitprofiles/:namespace/:name" element={<OwnClusterPage title="Fit Profiles"><FitProfileDetail /></OwnClusterPage>} />
                  <Route path="/atelier" element={<OwnClusterPage title="Atelier"><Atelier /></OwnClusterPage>} />
                  <Route path="/generator" element={<OwnClusterPage title="YAML Generator"><YAMLGenerator /></OwnClusterPage>} />
                  <Route path="/costs" element={<OwnClusterPage title="Cost Analysis"><Costs /></OwnClusterPage>} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/discovery" element={<OwnClusterPage title="Discovery"><Discovery /></OwnClusterPage>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </ServerGate>
            </Layout>
          </ServerProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
