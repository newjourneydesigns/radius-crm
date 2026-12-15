'use client';

import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import ProtectedRoute from '../../components/ProtectedRoute';
import PotentialLeadersOverview from '../../components/potential-leaders/PotentialLeadersOverview';
import { usePotentialLeadersOverview, type OverviewQuery } from '../../hooks/usePotentialLeadersOverview';

function Report() {
  const [query, setQuery] = useState<OverviewQuery>({ window: '6m', campus: '', acpd: '', circleType: '' });
  const { data, loading, refreshing, error, reload, refresh } = usePotentialLeadersOverview(query);
  return (
    <PotentialLeadersOverview
      data={data}
      loading={loading}
      error={error}
      query={query}
      onQueryChange={setQuery}
      onRetry={reload}
      refreshing={refreshing}
      onRefresh={refresh}
    />
  );
}

export default function PotentialLeadersPage() {
  const { isAdmin } = useAuth();
  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-[#0f1117]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-6">
          {isAdmin() ? (
            <Report />
          ) : (
            <p className="py-16 text-center text-sm text-slate-400">This report is available to ACPDs.</p>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
