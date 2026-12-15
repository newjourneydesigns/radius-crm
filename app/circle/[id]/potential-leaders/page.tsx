'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useAuth } from '../../../../contexts/AuthContext';
import ProtectedRoute from '../../../../components/ProtectedRoute';
import PotentialLeadersReport from '../../../../components/circle/PotentialLeadersReport';
import { usePotentialLeaders } from '../../../../hooks/usePotentialLeaders';
import type { PotentialLeadersWindow } from '../../../../lib/potentialLeaders';

function Report({ leaderId }: { leaderId: number }) {
  const [window, setWindow] = useState<PotentialLeadersWindow>('6m');
  const { data, loading, error, reload } = usePotentialLeaders(leaderId, window);
  return (
    <PotentialLeadersReport
      data={data}
      loading={loading}
      error={error}
      window={window}
      onWindowChange={setWindow}
      onRetry={reload}
    />
  );
}

export default function CirclePotentialLeadersPage() {
  const params = useParams();
  const leaderId = params?.id ? parseInt(params.id as string, 10) : 0;
  const { isAdmin } = useAuth();

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-[#0f1117]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-6">
          {isAdmin() ? (
            <Report leaderId={leaderId} />
          ) : (
            <p className="py-16 text-center text-sm text-slate-400">This report is available to ACPDs.</p>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
