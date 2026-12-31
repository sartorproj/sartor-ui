import { BrowserRouter, Routes, Route } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './components/ThemeProvider';
import Layout from './components/Layout';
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
import FitProfileRedirect from './pages/FitProfileRedirect';
import Atelier from './pages/Atelier';
import YAMLGenerator from './pages/YAMLGenerator';
import Costs from './pages/Costs';
import Analytics from './pages/Analytics';
import Discovery from './pages/Discovery';
import Changes from './pages/Changes';
import ChangeDetail from './pages/ChangeDetail';
import { BlockersPage, NodesPage } from './pages/NodeBlockers';
import Policies from './pages/Policies';
import PolicyDetail from './pages/PolicyDetail';
import { EditPolicy, NewPolicy } from './pages/PolicyEdit';
import Overrides from './pages/Overrides';
import AccessRules from './pages/AccessRules';
import { AccessRulePage, NewAccessRule } from './pages/AccessRuleEdit';
import AuditLog from './pages/AuditLog';
import Groups from './pages/Groups';
import People from './pages/People';
import PersonalTokens from './pages/PersonalTokens';
import { NewBootstrapToken, NewCluster } from './pages/ClusterRegistration';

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
                  <Route path="/fitprofiles" element={<FitProfiles />} />
                  <Route path="/clusters/:cluster/namespaces/:namespace/fit-profiles/:name" element={<FitProfileDetail />} />
                  <Route path="/fitprofiles/:namespace/:name" element={<FitProfileRedirect />} />
                  <Route path="/atelier" element={<Atelier />} />
                  <Route path="/generator" element={<YAMLGenerator />} />
                  <Route path="/costs" element={<Costs />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/discovery" element={<Discovery />} />
                  <Route path="/node-blockers" element={<BlockersPage />} />
                  <Route path="/node-blockers/nodes" element={<NodesPage />} />
                  <Route path="/changes" element={<Changes />} />
                  <Route path="/changes/:change" element={<ChangeDetail />} />
                  <Route path="/policies" element={<Policies />} />
                  {/* Not below /policies and /clusters, where they would be names. */}
                  <Route path="/new-policy" element={<NewPolicy />} />
                  <Route path="/policies/:policy" element={<PolicyDetail />} />
                  <Route path="/policies/:policy/edit" element={<EditPolicy />} />
                  <Route path="/overrides" element={<Overrides />} />
                  <Route path="/new-cluster" element={<NewCluster />} />
                  <Route path="/clusters/:cluster/bootstrap-token" element={<NewBootstrapToken />} />
                  <Route path="/access" element={<AccessRules />} />
                  <Route path="/new-access-rule" element={<NewAccessRule />} />
                  <Route path="/access/:rule" element={<AccessRulePage />} />
                  <Route path="/audit" element={<AuditLog />} />
                  <Route path="/groups" element={<Groups />} />
                  <Route path="/people" element={<People />} />
                  <Route path="/personal-tokens" element={<PersonalTokens />} />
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
