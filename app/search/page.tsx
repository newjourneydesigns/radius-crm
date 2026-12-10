'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { CircleLeader } from '../../lib/supabase';
import { formatTimeToAMPM } from '../../lib/timeUtils';
import DashboardFilterAdapter from '../../components/dashboard/DashboardFilterAdapter';
import MultiSelectFilter from '../../components/dashboard/MultiSelectFilter';
import ExportModal from '../../components/dashboard/ExportModal';
import ContactModal from '../../components/dashboard/ContactModal';
import InviteToCircleModal from '../../components/modals/InviteToCircleModal';
import ConnectPersonModal from '../../components/modals/ConnectPersonModal';
import AddPersonChoiceModal from '../../components/modals/AddPersonChoiceModal';
import AlertModal from '../../components/ui/AlertModal';
import { sendConnectReferral } from '../../lib/connectPersonReferral';
import { useAuth } from '../../contexts/AuthContext';
import { UserRoundPlus } from 'lucide-react';

interface CircleSearchResult {
  id: number;
  name: string;
  email?: string;
  phone?: string;
  campus: string;
  day: string;
  time: string;
  circle_type: string;
  status?: string;
  ccb_group_id?: string;
  leader_type?: string;
  frequency?: string;
  location?: string;
  circle_location?: string;
  acpd?: string;
}

type CircleLeadersSearchQuery = {
  select: (columns: string) => {
    order: (column: string) => Promise<{ data: CircleSearchResult[] | null; error: unknown }>;
  };
};

const ROSTER_COUNT_PAGE_SIZE = 1000;

const formatPhoneForDisplay = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return phone;
};

const DAY_ORDER: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

interface DashboardFilters {
  campus: string[];
  acpd?: string[];
  status?: string[];
  meetingDay: string[];
  circleType: string[];
  circleLocation: string[];
  eventSummary?: string;
  connected?: string;
  timeOfDay: string;
  searchTerm?: string;
  leaderType?: string;
}

const loadRosterCounts = async () => {
  const counts: Record<number, number> = {};
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('circle_roster_cache')
      .select('circle_leader_id')
      .eq('is_active', true)
      .order('circle_leader_id')
      .order('ccb_individual_id')
      .range(from, from + ROSTER_COUNT_PAGE_SIZE - 1);

    if (error) {
      throw error;
    }

    const rows = data || [];
    rows.forEach((r: { circle_leader_id: number | null }) => {
      if (typeof r.circle_leader_id !== 'number') return;
      counts[r.circle_leader_id] = (counts[r.circle_leader_id] || 0) + 1;
    });

    if (rows.length < ROSTER_COUNT_PAGE_SIZE) {
      break;
    }

    from += ROSTER_COUNT_PAGE_SIZE;
  }

  return counts;
};

export default function SearchPage() {
  const { user, isAuthenticated, isAdmin } = useAuth();
  const signedIn = isAuthenticated();
  const normalizeStatus = (status: string | null | undefined) => (status || '').trim().toLowerCase();

  // localStorage key for persisting filters
  const STORAGE_KEY = 'radius-find-circle-filters';
  const SORT_STORAGE_KEY = 'radius-find-circle-sort';

  // State for circle data
  const [circles, setCircles] = useState<CircleSearchResult[]>([]);
  const [filteredCircles, setFilteredCircles] = useState<CircleSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [rosterCounts, setRosterCounts] = useState<Record<number, number>>({});

  // State for filters - using dashboard filter structure
  // Initialise from localStorage when available
  const [filters, setFilters] = useState<DashboardFilters>(() => {
    const defaults = { campus: [], acpd: [], status: ['Active'], meetingDay: [], circleType: [], circleLocation: [], timeOfDay: 'all', searchTerm: '', leaderType: 'all' };
    if (typeof window === 'undefined') return defaults;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...defaults, ...JSON.parse(saved) };
    } catch { /* ignore */ }
    return defaults;
  });

  // State for export modal
  const [exportModal, setExportModal] = useState(false);
  // "Add person" on a row opens a chooser, which hands off to the invite or connect modal
  const [addPersonCircle, setAddPersonCircle] = useState<CircleSearchResult | null>(null);
  const [inviteCircle, setInviteCircle] = useState<CircleSearchResult | null>(null);
  const [connectCircle, setConnectCircle] = useState<CircleSearchResult | null>(null);
  const [alertState, setAlertState] = useState<{ type: 'success' | 'error'; title: string; message: string } | null>(null);

  // Call/text contact sheet opened from a phone number in the results table
  const [contactCircle, setContactCircle] = useState<CircleSearchResult | null>(null);

  // State for sorting
  const [sortConfig, setSortConfig] = useState<{
    key: keyof CircleSearchResult | 'roster' | null;
    direction: 'asc' | 'desc';
  }>(() => {
    if (typeof window === 'undefined') return { key: 'day', direction: 'asc' };
    try {
      const saved = localStorage.getItem(SORT_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch { /* ignore */ }
    return { key: 'day', direction: 'asc' };
  });

  // Persist filters to localStorage whenever they change
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(filters)); } catch { /* ignore */ }
  }, [filters]);

  // Persist sort config to localStorage whenever it changes
  useEffect(() => {
    try { localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(sortConfig)); } catch { /* ignore */ }
  }, [sortConfig]);

  // Ensure client-side hydration
  useEffect(() => {
    setIsClient(true);
  }, []);

  // Load active circles
  useEffect(() => {
    if (!isClient) return;
    
    const loadCircles = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const selectFields = signedIn
          ? 'id, name, email, phone, campus, day, time, circle_type, circle_location, status, ccb_group_id, leader_type, frequency, location, acpd'
          : 'id, name, campus, day, time, circle_type, circle_location, status, ccb_group_id, leader_type, frequency, location, acpd';

        const leadersQuery = supabase.from('circle_leaders') as unknown as CircleLeadersSearchQuery;

        // Public visitors only ever see active circles — filter on the server so
        // inactive/removed rows never cross the wire to signed-out users. Signed-in
        // RADIUS users get everything and filter by status client-side.
        // `ilike` matches the client's case-insensitive `active` check; status
        // values come from a controlled reference table, so no rows are missed.
        let builder = leadersQuery.select(selectFields) as any;
        if (!signedIn) {
          builder = builder.ilike('status', 'active');
        }

        const { data: allDataRaw, error: allError } = await builder.order('name');

        if (allError) {
          throw allError;
        }

        const allData = allDataRaw || [];

        // Backstop the server filter (trims stray whitespace the DB filter can't).
        const activeCircles = allData.filter(circle => normalizeStatus(circle.status) === 'active');
        const visibleCircles = signedIn ? allData : activeCircles;

        setCircles(visibleCircles);
        setFilteredCircles(visibleCircles);

        // Fetch roster counts from cache in pages so counts are not capped by the default API limit.
        setRosterCounts(await loadRosterCounts());
      } catch (error) {
        console.error('Error loading circles:', error);
        setError('Failed to load circles. Please try again.');
      } finally {
        setIsLoading(false);
      }
    };

    loadCircles();
  }, [isClient, signedIn]);

  // Apply filters and search
  useEffect(() => {
    let filtered = circles;

    // Apply search term
    if (filters.searchTerm && filters.searchTerm.trim()) {
      filtered = filtered.filter(circle =>
        circle.name.toLowerCase().includes(filters.searchTerm!.toLowerCase()) ||
        circle.campus.toLowerCase().includes(filters.searchTerm!.toLowerCase()) ||
        circle.circle_type.toLowerCase().includes(filters.searchTerm!.toLowerCase()) ||
        (circle.circle_location || '').toLowerCase().includes(filters.searchTerm!.toLowerCase())
      );
    }

    // Apply campus filter
    if (filters.campus && filters.campus.length > 0) {
      filtered = filtered.filter(circle => filters.campus.includes(circle.campus));
    }

    // Apply status filter for signed-in RADIUS users only. Public visitors are already limited to Active circles.
    if (signedIn && filters.status && filters.status.length > 0) {
      const selectedStatusSet = new Set(filters.status.map((status) => normalizeStatus(status)));
      filtered = filtered.filter(circle => selectedStatusSet.has(normalizeStatus(circle.status)));
    }

    // Apply circle type filter
    if (filters.circleType && filters.circleType.length > 0) {
      filtered = filtered.filter(circle => filters.circleType.includes(circle.circle_type));
    }

    // Apply circle location filter (where the circle meets: campus / city / online)
    if (filters.circleLocation && filters.circleLocation.length > 0) {
      filtered = filtered.filter(circle => filters.circleLocation.includes(circle.circle_location || ''));
    }

    // Apply meeting day filter
    if (filters.meetingDay && filters.meetingDay.length > 0) {
      filtered = filtered.filter(circle => filters.meetingDay.includes(circle.day));
    }

    // Apply ACPD filter
    if (filters.acpd && filters.acpd.length > 0) {
      const selectedAcpdSet = new Set(filters.acpd.map((a) => a.trim().toLowerCase()));
      filtered = filtered.filter(circle => selectedAcpdSet.has((circle.acpd || '').trim().toLowerCase()));
    }

    // Apply leader type filter
    if (filters.leaderType && filters.leaderType !== 'all') {
      filtered = filtered.filter(circle => (circle.leader_type || 'circle') === filters.leaderType);
    }

    // Apply time of day filter
    if (filters.timeOfDay && filters.timeOfDay !== 'all') {
      filtered = filtered.filter(circle => {
        if (!circle.time) return false;
        
        const formattedTime = formatTimeToAMPM(circle.time);
        return formattedTime.toLowerCase().includes(filters.timeOfDay.toLowerCase());
      });
    }

    // Apply sorting
    if (sortConfig.key) {
      const dir = sortConfig.direction === 'asc' ? 1 : -1;
      filtered.sort((a, b) => {
        if (sortConfig.key === 'day') {
          const aRank = DAY_ORDER[(a.day || '').trim().toLowerCase()] ?? 99;
          const bRank = DAY_ORDER[(b.day || '').trim().toLowerCase()] ?? 99;
          if (aRank !== bRank) return (aRank - bRank) * dir;
          // Secondary sort by name for stable grouping within a day
          return a.name.localeCompare(b.name);
        }
        if (sortConfig.key === 'roster') {
          const aCount = rosterCounts[a.id] ?? -1;
          const bCount = rosterCounts[b.id] ?? -1;
          if (aCount !== bCount) return (aCount - bCount) * dir;
          return a.name.localeCompare(b.name);
        }
        const aValue = a[sortConfig.key as keyof CircleSearchResult] ?? '';
        const bValue = b[sortConfig.key as keyof CircleSearchResult] ?? '';
        if (aValue < bValue) return -1 * dir;
        if (aValue > bValue) return 1 * dir;
        return 0;
      });
    }

    setFilteredCircles(filtered);
  }, [circles, filters, signedIn, sortConfig, rosterCounts]);

  // Handle filter changes (using dashboard filter structure)
  const handleFiltersChange = (newFilters: Partial<DashboardFilters>) => {
    setFilters(prev => ({
      ...prev,
      ...newFilters
    }));
  };

  // Handle sorting
  const handleSort = (key: keyof CircleSearchResult | 'roster') => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // Clear all filters
  const clearAllFilters = () => {
    const defaults: DashboardFilters = {
      campus: [],
      acpd: [],
      status: ['Active'],
      meetingDay: [],
      circleType: [],
      circleLocation: [],
      timeOfDay: 'all',
      searchTerm: '',
      leaderType: 'all'
    };
    setFilters(defaults);
    setSortConfig({ key: 'day', direction: 'asc' });
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SORT_STORAGE_KEY);
    } catch { /* ignore */ }
  };

  const statusOptions = useMemo(() => {
    const statuses = circles
      .map((circle) => circle.status)
      .filter((status): status is string => Boolean(status && status.trim()))
      .map((status) => status.trim());
    return Array.from(new Set(statuses)).sort((a, b) => {
      if (a === 'Active') return -1;
      if (b === 'Active') return 1;
      return a.localeCompare(b);
    });
  }, [circles]);

  const selectedStatuses = filters.status || [];

  const formatStatus = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);

  const acpdOptions = useMemo(() => {
    const names = circles
      .map((c) => c.acpd)
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim());
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }, [circles]);

  const selectedAcpd = filters.acpd || [];

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#0f1117] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
            <div className="flex">
              <div className="flex-shrink-0">
                <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="ml-3">
                <h3 className="text-sm font-medium text-red-800 dark:text-red-200">
                  Error Loading Circles
                </h3>
                <div className="mt-2 text-sm text-red-700 dark:text-red-300">
                  <p>{error}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0f1117]">
      <div className="bg-white dark:bg-gray-800 shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="py-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
                  Find a Circle
                </h1>
              </div>
              <div className="flex items-center gap-2">
                {isAdmin() && (
                  <Link
                    href="/leaders/new"
                    className="btn-success inline-flex items-center px-4 py-2 rounded-lg text-sm"
                  >
                    <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                    </svg>
                    Add Leader
                  </Link>
                )}
                <button
                  onClick={() => setExportModal(true)}
                  className="btn-secondary inline-flex items-center px-4 py-2 rounded-lg text-sm"
                >
                  <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Export
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Filters using Dashboard Filter Component */}
        <DashboardFilterAdapter
          filters={filters}
          onFiltersChange={handleFiltersChange}
          onClearAllFilters={clearAllFilters}
          totalLeaders={filteredCircles.length}
          allLeaders={circles}
        />

        {signedIn && (
          <div className="relative z-30 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <MultiSelectFilter
              label="Status"
              allLabel="All Statuses"
              options={statusOptions}
              selected={selectedStatuses}
              onChange={(status) => setFilters((prev) => ({ ...prev, status }))}
              formatOption={formatStatus}
            />
            <MultiSelectFilter
              label="ACPD"
              allLabel="All ACPDs"
              options={acpdOptions}
              selected={selectedAcpd}
              onChange={(acpd) => setFilters((prev) => ({ ...prev, acpd }))}
            />
          </div>
        )}

        {/* Leader Type Filter */}
        <div className="flex items-center gap-2 mb-4">
          {(['all', 'circle', 'host_team'] as const).map((type) => (
            <button
              key={type}
              onClick={() => setFilters(prev => ({ ...prev, leaderType: type }))}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                (filters.leaderType || 'all') === type
                  ? type === 'host_team'
                    ? 'bg-violet-600 text-white'
                    : 'bg-vc-600 text-white'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
              }`}
            >
              {type === 'all' ? 'All Leaders' : type === 'circle' ? 'Circles' : 'Teams'}
            </button>
          ))}
        </div>

        {/* Circle Count + Roster Total */}
        {!isLoading && (
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {filteredCircles.length === circles.length ? (
                <span>
                  <span className="font-semibold text-gray-900 dark:text-white">{circles.length}</span> circle{circles.length !== 1 ? 's' : ''}
                </span>
              ) : (
                <span>
                  Showing <span className="font-semibold text-gray-900 dark:text-white">{filteredCircles.length}</span> of <span className="font-semibold text-gray-900 dark:text-white">{circles.length}</span> circle{circles.length !== 1 ? 's' : ''}
                </span>
              )}
              {(() => {
                if (!signedIn) return null;
                const totalRoster = filteredCircles.reduce((sum, c) => sum + (rosterCounts[c.id] || 0), 0);
                return totalRoster > 0 ? (
                  <span className="ml-3 text-gray-400 dark:text-gray-500">
                    · <span className="font-semibold text-gray-900 dark:text-white">{totalRoster}</span> total roster member{totalRoster !== 1 ? 's' : ''}
                  </span>
                ) : null;
              })()}
            </p>
          </div>
        )}

        {/* Results */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-visible">
          {isLoading ? (
            <div className="p-8 text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-vc-500"></div>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Loading circles...</p>
            </div>
          ) : filteredCircles.length === 0 ? (
            <div className="p-8 text-center">
              <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <h3 className="mt-2 text-sm font-medium text-gray-900 dark:text-white">No circles found</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Try adjusting your search criteria or filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th 
                      scope="col" 
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('name')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Circle Leader</span>
                        {sortConfig.key === 'name' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                    {signedIn && (
                      <th
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                      >
                        Phone
                      </th>
                    )}
                    <th
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('circle_type')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Type</span>
                        {sortConfig.key === 'circle_type' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('circle_location')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Circle Location</span>
                        {sortConfig.key === 'circle_location' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('day')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Day</span>
                        {sortConfig.key === 'day' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('time')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Time</span>
                        {sortConfig.key === 'time' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('location')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Location</span>
                        {sortConfig.key === 'location' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600"
                      onClick={() => handleSort('campus')}
                    >
                      <div className="flex items-center space-x-1">
                        <span>Campus</span>
                        {sortConfig.key === 'campus' && (
                          <span className="text-blue-500">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>

                    {signedIn && (
                      <th
                        scope="col"
                        className="px-4 py-3 text-center text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider cursor-pointer hover:text-gray-700 dark:hover:text-gray-200"
                        onClick={() => handleSort('roster')}
                      >
                        <div className="flex items-center justify-center space-x-1">
                          <span>Roster</span>
                          {sortConfig.key === 'roster' && (
                            <span className="text-gray-400">
                              {sortConfig.direction === 'asc' ? '↑' : '↓'}
                            </span>
                          )}
                        </div>
                      </th>
                    )}

                    {signedIn && (
                      <th
                        scope="col"
                        className="pl-2 pr-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                      >
                        <span className="sr-only">Actions</span>
                      </th>
                    )}

                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                  {filteredCircles.map((circle) => (
                    <tr key={circle.id} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                      <td className="px-4 py-4 whitespace-nowrap">
                        <Link
                          href={`/circle/${circle.id}`}
                          className="text-sm font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:underline"
                        >
                          {circle.name || 'Unknown'}
                        </Link>
                      </td>
                      {signedIn && (
                        <td className="px-4 py-4 whitespace-nowrap">
                          {circle.phone ? (
                            <button
                              type="button"
                              onClick={() => setContactCircle(circle)}
                              className="text-sm text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
                              title={`Call or text ${circle.name || 'this leader'}`}
                            >
                              {formatPhoneForDisplay(circle.phone)}
                            </button>
                          ) : (
                            <span className="text-sm text-gray-400 dark:text-gray-500">—</span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900 dark:text-white">
                          {circle.circle_type || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900 dark:text-white">
                          {circle.circle_location || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900 dark:text-white">
                          {circle.day || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900 dark:text-white">
                          {formatTimeToAMPM(circle.time) || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-sm text-gray-900 dark:text-white">
                          {circle.location || <span className="text-gray-400 dark:text-gray-500">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900 dark:text-white">
                          {circle.campus || '-'}
                        </div>
                      </td>

                      {signedIn && (
                      <td className="px-4 py-4 whitespace-nowrap text-center">
                        {typeof rosterCounts[circle.id] === 'number' ? (
                          <Link
                            href={`/circle/${circle.id}/roster`}
                            className="inline-flex items-center px-2 py-1 text-xs font-medium text-slate-300 bg-zinc-700/50 hover:bg-zinc-700 rounded-full transition-colors"
                          >
                            {rosterCounts[circle.id]}
                          </Link>
                        ) : (
                          <span className="text-xs text-gray-300 dark:text-gray-600">-</span>
                        )}
                      </td>
                      )}

                      {signedIn && (
                        <td className="pl-2 pr-4 py-4 whitespace-nowrap text-left">
                          <button
                            type="button"
                            onClick={() => setAddPersonCircle(circle)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-900/30 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 active:bg-cyan-100 dark:active:bg-cyan-900/60 rounded-md transition-colors"
                            title={`Invite a new person to ${circle.name || 'this'}'s circle, or connect them with the leader`}
                          >
                            <UserRoundPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            Add person
                          </button>
                        </td>
                      )}

                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Export Modal */}
      <ExportModal
        isOpen={exportModal}
        onClose={() => setExportModal(false)}
        leaders={filteredCircles as unknown as CircleLeader[]}
      />

      {/* Call / Text Contact Modal */}
      {contactCircle && (
        <ContactModal
          isOpen={!!contactCircle}
          onClose={() => setContactCircle(null)}
          name={contactCircle.name || 'Circle Leader'}
          email={contactCircle.email || ''}
          phone={contactCircle.phone ? formatPhoneForDisplay(contactCircle.phone) : ''}
        />
      )}

      {/* Add person: choose invite or connect */}
      <AddPersonChoiceModal
        isOpen={!!addPersonCircle}
        onClose={() => setAddPersonCircle(null)}
        leaderName={addPersonCircle?.name || ''}
        onInvite={() => {
          setInviteCircle(addPersonCircle);
          setAddPersonCircle(null);
        }}
        onConnect={() => {
          setConnectCircle(addPersonCircle);
          setAddPersonCircle(null);
        }}
      />

      {/* Connect New Person Modal — texts the leader and saves a referral note */}
      <ConnectPersonModal
        isOpen={!!connectCircle}
        onClose={() => setConnectCircle(null)}
        leaderName={connectCircle?.name || ''}
        currentUserName={user?.name || ''}
        onSend={async (_personName, _phone, _email, message) => {
          if (!connectCircle || !user?.id) throw new Error('Not signed in');
          const openedMessages = await sendConnectReferral({
            leaderId: connectCircle.id,
            leaderPhone: connectCircle.phone,
            userId: user.id,
            message,
          });
          setAlertState({
            type: 'success',
            title: 'Referral Saved',
            message: openedMessages
              ? 'The referral has been saved to notes and Messages app opened.'
              : 'The referral has been saved to notes.',
          });
        }}
      />

      <AlertModal
        isOpen={!!alertState}
        onClose={() => setAlertState(null)}
        type={alertState?.type}
        title={alertState?.title || ''}
        message={alertState?.message || ''}
      />

      {/* Invite to Circle Modal */}
      {inviteCircle && (
        <InviteToCircleModal
          isOpen={!!inviteCircle}
          onClose={() => setInviteCircle(null)}
          circle={{
            leaderName: inviteCircle.name,
            campus: inviteCircle.campus,
            day: inviteCircle.day,
            time: inviteCircle.time,
            frequency: inviteCircle.frequency,
            location: inviteCircle.location,
            acpdName: inviteCircle.acpd,
          }}
          onSend={async (_personName, phone, _email, message) => {
            if (phone) {
              const cleanPhone = phone.replace(/\D/g, '');
              const encodedMessage = encodeURIComponent(message);
              window.location.href = `sms:${cleanPhone}&body=${encodedMessage}`;
            } else {
              await navigator.clipboard.writeText(message);
            }
          }}
        />
      )}
    </div>
  );
}
