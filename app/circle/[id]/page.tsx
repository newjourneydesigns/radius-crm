
'use client';

import { ensureDefaultFrequencies } from '../../../lib/frequencyUtils';
import { isTeamsToolkitEnabled } from '../../../lib/teams-toolkit/feature-flag';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { Lightbulb } from 'lucide-react';
import { supabase, type CircleLeader } from '../../../lib/supabase';
import { apiFetch } from '../../../lib/apiClient';
import { useAuth } from '../../../contexts/AuthContext';
import AlertModal from '../../../components/ui/AlertModal';
import ConfirmModal from '../../../components/ui/ConfirmModal';
import LogConnectionModal from '../../../components/dashboard/LogConnectionModal';
import ConnectPersonModal from '../../../components/modals/ConnectPersonModal';
import InviteToCircleModal from '../../../components/modals/InviteToCircleModal';
import { sendConnectReferral } from '../../../lib/connectPersonReferral';
import EventSummaryReminderModal from '../../../components/modals/EventSummaryReminderModal';
import EventExplorerModal from '../../../components/modals/EventExplorerModal';
import ProtectedRoute from '../../../components/ProtectedRoute';
import AddToBoardModal from '../../../components/modals/AddToBoardModal';

import AttendanceTrends from '../../../components/circle/AttendanceTrends';
import CircleAiSummary from '../../../components/circle/CircleAiSummary';
import CircleLeaderProfileSkeleton from '../../../components/circle/CircleLeaderProfileSkeleton';
import { useLeadershipSnapshots } from '../../../hooks/useLeadershipSnapshots';
import { useRealtimeSubscription, RealtimeSubscriptionConfig } from '../../../hooks/useRealtimeSubscription';
import { calculateSuggestedScore, getFinalScore } from '../../../lib/evaluationQuestions';
import { extractCcbGroupId, extractCcbIndividualId } from '../../../lib/ccbGroupId';
import ResyncPreviewModal from '../../../components/circle/ResyncPreviewModal';
import ProfileHeader, { ProfileEditFooter } from '../../../components/circle/ProfileHeader';
import {
  CircleLeaderToolkitCard,
  CircleToolkitOnboardingTrigger,
  LeaderAccessControl,
  TeamsToolkitAdminCard,
} from '../../../components/circle/LeaderToolkitCards';
import QuickActionsCard from '../../../components/circle/QuickActionsCard';
import CircleInfoSection from '../../../components/circle/CircleInfoSection';
import PrimaryLeaderSection from '../../../components/circle/PrimaryLeaderSection';
import AdditionalLeaderSection from '../../../components/circle/AdditionalLeaderSection';
import {
  HealthSnapshotMobileCard,
  HealthSnapshotSidebarCard,
  ScorecardMobileCard,
  ScorecardSidebarCard,
} from '../../../components/circle/ProfileSnapshotCards';
import PhoneActionModal from '../../../components/circle/PhoneActionModal';
import FollowUpDateModal from '../../../components/circle/FollowUpDateModal';
import type { CircleSummaryAccessStatus } from '../../../lib/circleProfileHelpers';
import {
  CCB_BASE_URL,
  errorMessage,
  formatDateTime,
  getLocalISODate,
  normalizeCircleTypeValue,
  uniqueByValue,
} from '../../../lib/circleProfileHelpers';

export default function CircleLeaderProfilePage() {
  const params = useParams();
  const leaderId = params?.id ? parseInt(params.id as string) : 0;
  const { user, isAdmin } = useAuth();
  const [scorecardSummary, setScorecardSummary] = useState<{ reach: number; connect: number; disciple: number; develop: number; average: number } | null>(null);
  const { snapshots: healthSnapshots, loadForLeader: loadHealthSnapshots } = useLeadershipSnapshots();
  const latestHealth = healthSnapshots[0] ?? null;
  useEffect(() => {
    if (leaderId) loadHealthSnapshots(leaderId);
  }, [leaderId, loadHealthSnapshots]);

  const [leader, setLeader] = useState<CircleLeader | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSendingMagicLink, setIsSendingMagicLink] = useState(false);
  const [isOpeningCircleSummary, setIsOpeningCircleSummary] = useState(false);
  const [circleSummaryAccess, setCircleSummaryAccess] = useState<CircleSummaryAccessStatus | null>(null);
  const [isLoadingCircleSummaryAccess, setIsLoadingCircleSummaryAccess] = useState(false);
  const [isUpdatingCircleSummaryAccess, setIsUpdatingCircleSummaryAccess] = useState(false);
  const [isRestartingCircleToolkitOnboarding, setIsRestartingCircleToolkitOnboarding] = useState(false);
  const [isUpdatingFollowUp, setIsUpdatingFollowUp] = useState(false);
  const [showFollowUpDateModal, setShowFollowUpDateModal] = useState(false);
  const [followUpDateValue, setFollowUpDateValue] = useState('');
  const [followUpTimeValue, setFollowUpTimeValue] = useState('');
  const [followUpNoteValue, setFollowUpNoteValue] = useState('');
  const [showAddToBoardModal, setShowAddToBoardModal] = useState(false);
  const [savedFollowUpDate, setSavedFollowUpDate] = useState('');
  const [savedFollowUpTime, setSavedFollowUpTime] = useState('');
  const [showClearFollowUpConfirm, setShowClearFollowUpConfirm] = useState(false);
  const [showAlert, setShowAlert] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string;
  }>({
    isOpen: false,
    type: 'info',
    title: '',
    message: ''
  });
  const [editedLeader, setEditedLeader] = useState<Partial<CircleLeader>>({});
  const [isSavingLeader, setIsSavingLeader] = useState(false);
  const [isResyncing, setIsResyncing] = useState(false);
  const [resyncPreview, setResyncPreview] = useState<{
    changes: Array<{ field: string; label: string; from: string; to: string }>;
    values: Record<string, any>;
  } | null>(null);
  // Which proposed fields to actually write. CCB is authoritative for the meeting
  // details but not for everything — a circle led by a couple keeps its RADIUS
  // name, not the one main leader CCB has on the group.
  const [resyncSelected, setResyncSelected] = useState<Set<string>>(new Set());
  // CCB ID overrides (edit mode). We store IDs and derive the CCB URLs from them.
  const [ccbIndividualIdInput, setCcbIndividualIdInput] = useState('');
  const [additionalCcbIndividualIdInput, setAdditionalCcbIndividualIdInput] = useState('');
  const [ccbEventIdsInput, setCcbEventIdsInput] = useState('');
  const [leaderError, setLeaderError] = useState('');
  const [directors, setDirectors] = useState<Array<{id: number, name: string}>>([]);
  const [hostTeamDirectors, setHostTeamDirectors] = useState<Array<{id: number, name: string}>>([]);
  const [showLogConnectionModal, setShowLogConnectionModal] = useState(false);
  const [showConnectPersonModal, setShowConnectPersonModal] = useState(false);
  const [showInvitePersonModal, setShowInvitePersonModal] = useState(false);
  const [showEventSummaryReminderModal, setShowEventSummaryReminderModal] = useState(false);
  const [showEventExplorerModal, setShowEventExplorerModal] = useState(false);
  const [sentReminderMessages, setSentReminderMessages] = useState<number[]>([]);
  const [phoneActionModal, setPhoneActionModal] = useState<{ phone: string; name: string } | null>(null);
  
  // Key to force AttendanceTrends refresh after pulling event summaries
  const [attendanceRefreshKey, setAttendanceRefreshKey] = useState(0);
  const [rosterCount, setRosterCount] = useState<number | null>(null);

  // Most recent connection for this leader — surfaced in the header to keep
  // connection a visible priority.
  const [lastConnection, setLastConnection] = useState<{
    date: string;
    type: string | null;
    note: string | null;
  } | null>(null);
  const [lastConnectionLoaded, setLastConnectionLoaded] = useState(false);

  // Reference data state
  const [campuses, setCampuses] = useState<Array<{id: number, value: string}>>([]);
  const [statuses, setStatuses] = useState<Array<{id: number, value: string}>>([]);
  const [circleTypes, setCircleTypes] = useState<Array<{id: number, value: string}>>([]);
  const [frequencies, setFrequencies] = useState<Array<{id: number, value: string}>>([]);

  useEffect(() => {
    // Load all data in parallel for faster page load
    const loadLeaderData = async () => {
      try {
        // Fire ALL independent queries in parallel
        const [
          leaderResult,
          directorsResult,
          htDirectorsResult,
          campusesResult,
          statusesResult,
          circleTypesResult,
          frequenciesResult,
        ] = await Promise.all([
          supabase.from('circle_leaders').select('*').eq('id', leaderId).single(),
          supabase.from('acpd_list').select('id, name').eq('active', true).order('name'),
          supabase.from('directors_list').select('id, name').eq('active', true).order('name'),
          supabase.from('campuses').select('*').order('value'),
          supabase.from('statuses').select('*').order('value'),
          supabase.from('circle_types').select('*').order('value'),
          supabase.from('frequencies').select('*').order('value'),
        ]);

        // Process leader
        if (leaderResult.data && !leaderResult.error) {
          // Auto-populate ccb_group_id from profile link if missing
          const ld = leaderResult.data;
          if (!ld.ccb_group_id && ld.ccb_profile_link) {
            const extracted = extractCcbGroupId(ld.ccb_profile_link);
            if (extracted) {
              ld.ccb_group_id = extracted;
              // Persist it silently
              supabase.from('circle_leaders').update({ ccb_group_id: extracted }).eq('id', leaderId).then();
            }
          }
          setLeader(ld);

          // Fetch roster count from cache
          if (ld.ccb_group_id) {
            supabase
              .from('circle_roster_cache')
              .select('id', { count: 'exact', head: true })
              .eq('circle_leader_id', leaderId)
              .eq('is_active', true)
              .then(({ count }) => {
                if (count !== null) setRosterCount(count);
              });
          }
        } else {
          // Leave leader null so the "Leader Not Found" state renders. Never
          // fabricate a placeholder record — it would mask an RLS/connectivity
          // failure behind plausible-looking wrong data.
          if (leaderResult.error) {
            console.error('Failed to load Circle Leader:', leaderResult.error);
          }
          setLeader(null);
        }

        // Process directors
        if (htDirectorsResult.data && !htDirectorsResult.error) {
          setHostTeamDirectors(htDirectorsResult.data);
        }
        if (directorsResult.data && !directorsResult.error) {
          setDirectors(directorsResult.data);
        } else {
          // No fabricated directors — an empty list is honest when the query fails.
          setDirectors([]);
        }

        // Process reference data
        if (campusesResult.data) setCampuses(campusesResult.data);
        if (statusesResult.data) setStatuses(uniqueByValue(statusesResult.data));
        if (circleTypesResult.data) {
          const normalized = circleTypesResult.data.map((t: any) => ({
            ...t,
            value: normalizeCircleTypeValue(t.value)
          }));
          setCircleTypes(uniqueByValue(normalized));
        }
        if (frequenciesResult.data) setFrequencies(uniqueByValue(ensureDefaultFrequencies(frequenciesResult.data)));

      } catch (error) {
        console.error('Error loading leader data:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadLeaderData();
    (async () => {
      const [evalsResult, directResult] = await Promise.all([
        supabase
          .from('leader_category_evaluations')
          .select('id, category, manual_override_score')
          .eq('leader_id', leaderId),
        supabase
          .from('circle_leader_scores')
          .select('reach_score, connect_score, disciple_score, develop_score')
          .eq('circle_leader_id', leaderId)
          .order('scored_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1),
      ]);

      const evals = evalsResult.data || [];
      const directRow = directResult.data?.[0] || null;

      const answersByEval: Record<number, Record<string, 'yes' | 'no' | 'unsure' | null>> = {};
      if (evals.length > 0) {
        const { data: answers } = await supabase
          .from('leader_category_answers')
          .select('evaluation_id, question_key, answer')
          .in('evaluation_id', evals.map((e: any) => e.id));
        for (const a of (answers || [])) {
          if (!answersByEval[a.evaluation_id]) answersByEval[a.evaluation_id] = {};
          answersByEval[a.evaluation_id][a.question_key] = a.answer;
        }
      }

      const evalByCategory: Record<string, any> = {};
      for (const e of evals) evalByCategory[e.category] = e;

      const dims = ['reach', 'connect', 'disciple', 'develop'] as const;
      const computed: Record<string, number | null> = {};
      for (const dim of dims) {
        const ev = evalByCategory[dim];
        const override = ev?.manual_override_score ?? null;
        const suggested = ev ? calculateSuggestedScore(answersByEval[ev.id] || {}) : null;
        const fallback = directRow ? (directRow as any)[`${dim}_score`] : null;
        computed[dim] = getFinalScore(override, suggested, fallback);
      }

      const { reach, connect, disciple, develop } = computed;
      const vals = [reach, connect, disciple, develop].filter((v): v is number => v !== null);
      if (vals.length === 4) {
        const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
        setScorecardSummary({ reach: reach!, connect: connect!, disciple: disciple!, develop: develop!, average: avg });
      }
    })();
  }, [leaderId]);

  // ── Auto-sync attendance from CCB if stale (>6 days) ──────────────
  const attendanceSyncAttempted = useRef(false);
  useEffect(() => {
    if (!leader?.name || !leader?.ccb_group_id || attendanceSyncAttempted.current) return;
    attendanceSyncAttempted.current = true;

    (async () => {
      try {
        // Check the most recent synced_at for this leader
        const { data: latest } = await supabase
          .from('circle_meeting_occurrences')
          .select('synced_at')
          .eq('leader_id', leaderId)
          .not('synced_at', 'is', null)
          .order('synced_at', { ascending: false })
          .limit(1)
          .single();

        const sixDaysMs = 6 * 24 * 60 * 60 * 1000;
        const isStale = !latest?.synced_at ||
          (Date.now() - new Date(latest.synced_at).getTime()) > sixDaysMs;

        if (!isStale) return;

        console.log(`🔄 Attendance data stale for leader ${leaderId} (${leader.name}), auto-syncing from CCB…`);

        // Use the event-attendance API (searches CCB by name + date range)
        // and writes through to circle_meeting_occurrences automatically
        const today = new Date();
        const fourWeeksAgo = new Date(today);
        fourWeeksAgo.setDate(today.getDate() - 28);

        const res = await apiFetch('/api/ccb/event-attendance/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: fourWeeksAgo.toISOString().split('T')[0],
            endDate: today.toISOString().split('T')[0],
            groupName: leader.name,
          }),
        });

        if (res.ok) {
          const result = await res.json();
          console.log(`✅ Attendance auto-sync complete for ${leader.name}: ${result.count || 0} events`);
          if (result.count > 0) {
            setAttendanceRefreshKey((k) => k + 1);
          }
        } else {
          console.warn(`⚠️ Attendance auto-sync failed for ${leader.name}:`, res.status);
        }
      } catch (err) {
        console.warn('Attendance auto-sync error:', err);
      }
    })();
  }, [leader?.name, leader?.ccb_group_id, leaderId]);

  // ── Supabase Real-Time for this leader ────────────────────────────
  const realtimeDebounce = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Lightweight reload of just the leader row (used by real-time)
  const reloadLeader = useCallback(async () => {
    const { data } = await supabase
      .from('circle_leaders')
      .select('*')
      .eq('id', leaderId)
      .single();
    if (data) setLeader(data);
  }, [leaderId]);

  // Load the most recent connection (date + type + note) for the header card.
  const loadLastConnection = useCallback(async () => {
    if (!leaderId) return;
    try {
      let { data, error } = await supabase
        .from('connections')
        .select('date_of_connection, note, connection_types(name)')
        .eq('circle_leader_id', leaderId)
        .order('date_of_connection', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      // Fall back to a typeless query if the embedded join isn't available.
      if (error) {
        const fallback = await supabase
          .from('connections')
          .select('date_of_connection, note')
          .eq('circle_leader_id', leaderId)
          .order('date_of_connection', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        data = fallback.data as any;
        error = fallback.error;
      }

      if (!error && data) {
        const rawType = (data as any).connection_types;
        const type = Array.isArray(rawType) ? rawType[0]?.name ?? null : rawType?.name ?? null;
        setLastConnection({
          date: (data as any).date_of_connection,
          type,
          note: (data as any).note ?? null,
        });
      } else {
        setLastConnection(null);
      }
    } catch {
      setLastConnection(null);
    } finally {
      setLastConnectionLoaded(true);
    }
  }, [leaderId]);

  useEffect(() => {
    loadLastConnection();
  }, [loadLastConnection]);

  const handleLeaderRealtime = useCallback(
    (payload: any) => {
      const table = (payload as any).table as string;
      if (realtimeDebounce.current[table]) clearTimeout(realtimeDebounce.current[table]);
      realtimeDebounce.current[table] = setTimeout(() => {
        if (table === 'circle_leaders') reloadLeader();
      }, 300);
    },
    [reloadLeader],
  );

  const leaderRealtimeSubs: RealtimeSubscriptionConfig[] = useMemo(() => [
    { table: 'circle_leaders', event: 'UPDATE', filter: `id=eq.${leaderId}` },
  ], [leaderId]);

  useRealtimeSubscription(
    `leader-${leaderId}`,
    leaderRealtimeSubs,
    handleLeaderRealtime,
    leaderId > 0,
  );

  // Cleanup debounce timers on unmount
  useEffect(() => {
    return () => {
      Object.values(realtimeDebounce.current).forEach(clearTimeout);
    };
  }, []);

  // Quick Action Handlers
  const handleSendEmail = () => {
    if (!leader) return;
    
    const emails: string[] = [];
    const names: string[] = [];
    
    if (leader.email) {
      emails.push(leader.email);
      names.push(leader.name.split(' ')[0]);
    }
    
    if (leader.additional_leader_email) {
      emails.push(leader.additional_leader_email);
      names.push(leader.additional_leader_name?.split(' ')[0] || 'there');
    }
    
    if (emails.length === 0) {
      setShowAlert({
        isOpen: true,
        type: 'warning',
        title: 'No Email Address',
        message: 'No email address available for this leader.'
      });
      return;
    }
    
    const subject = `Circle Leader Communication - ${leader.name}`;
    const greeting = names.length > 1 ? `Hi ${names.join(' and ')}!` : `Hi ${names[0]}!`;
    const mailtoUrl = `mailto:${emails.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(greeting)}`;
    
    window.open(mailtoUrl, '_blank');
  };

  const openEmailLink = (email: string, name: string) => {
    const subject = `Circle Leader Communication - ${name}`;
    const greeting = `Hi ${name.split(' ')[0]}!`;
    window.open(`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(greeting)}`, '_blank');
  };

  const callNumber = (phone: string) => {
    window.open(`tel:${phone.replace(/\D/g, '')}`, '_self');
  };

  const textNumber = (phone: string, name: string) => {
    const greeting = `Hi ${name.split(' ')[0]}!`;
    window.open(`sms:${phone.replace(/\D/g, '')}?body=${encodeURIComponent(greeting)}`, '_blank');
  };

  // Load sent reminder messages for this week
  useEffect(() => {
    const loadSentReminderMessages = async () => {
      if (!leaderId) return;

      try {
        // Get the current week's Saturday boundary at 11:59:59 PM CT
        // Week runs from Saturday 11:59:59 PM CT to next Saturday 11:59:59 PM CT
        const now = new Date();
        
        // Convert to Central Time
        const ctTime = new Date(now.toLocaleString('en-US', { timeZone: 'America/Chicago' }));
        
        // Find the most recent Saturday at 11:59:59 PM CT
        const dayOfWeek = ctTime.getDay(); // 0 = Sunday, 6 = Saturday
        const daysToLastSaturday = dayOfWeek === 6 ? 0 : (dayOfWeek + 1);
        
        const lastSaturday = new Date(ctTime);
        lastSaturday.setDate(ctTime.getDate() - daysToLastSaturday);
        lastSaturday.setHours(23, 59, 59, 999); // 11:59:59 PM
        
        // If we haven't passed Saturday 11:59:59 PM yet this week, use previous Saturday
        if (ctTime < lastSaturday) {
          lastSaturday.setDate(lastSaturday.getDate() - 7);
        }
        
        const weekStartStr = lastSaturday.toISOString().split('T')[0];

        // Query followups for this leader and this week
        const { data, error } = await supabase
          .from('event_summary_followups')
          .select('message_number')
          .eq('circle_leader_id', leaderId)
          .eq('week_start_date', weekStartStr);

        if (data && !error) {
          setSentReminderMessages(data.map(row => row.message_number));
        }
      } catch (error) {
        console.error('Error loading sent reminder messages:', error);
      }
    };

    loadSentReminderMessages();
  }, [leaderId, leader?.event_summary_received, leader?.event_summary_skipped]);

  // Helper function to get week start date (Saturday at 11:59:59 PM CT)
  const getWeekStartDate = () => {
    const now = new Date();
    
    // Convert to Central Time
    const ctTime = new Date(now.toLocaleString('en-US', { timeZone: 'America/Chicago' }));
    
    // Find the most recent Saturday at 11:59:59 PM CT
    const dayOfWeek = ctTime.getDay(); // 0 = Sunday, 6 = Saturday
    const daysToLastSaturday = dayOfWeek === 6 ? 0 : (dayOfWeek + 1);
    
    const lastSaturday = new Date(ctTime);
    lastSaturday.setDate(ctTime.getDate() - daysToLastSaturday);
    lastSaturday.setHours(23, 59, 59, 999); // 11:59:59 PM
    
    // If we haven't passed Saturday 11:59:59 PM yet this week, use previous Saturday
    if (ctTime < lastSaturday) {
      lastSaturday.setDate(lastSaturday.getDate() - 7);
    }
    
    return lastSaturday.toISOString().split('T')[0];
  };

  const handleSendEventSummaryReminder = async (messageNumber: number, messageText: string) => {
    if (!leader || !user?.id) return;

    try {
      const today = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });

      // Create note with timestamp and message number
      const noteContent = `[Event Summary Reminder ${messageNumber} - ${today}]\n\n${messageText}`;

      // Save to notes
      const { error: noteError } = await supabase
        .from('notes')
        .insert({
          circle_leader_id: leaderId,
          content: noteContent,
          created_by: user.id
        });

      if (noteError) throw noteError;

      // Save to event_summary_followups for tracking
      const { error: followupError } = await supabase
        .from('event_summary_followups')
        .insert({
          circle_leader_id: leaderId,
          message_number: messageNumber,
          sent_by: user.id,
          week_start_date: getWeekStartDate()
        });

      if (followupError) throw followupError;

      // Update sent messages state
      setSentReminderMessages(prev => [...prev, messageNumber]);

      // Open Messages app if leader has phone
      if (leader.phone) {
        const cleanPhone = leader.phone.replace(/\D/g, '');
        const encodedMessage = encodeURIComponent(messageText);
        const smsUrl = `sms:${cleanPhone}&body=${encodedMessage}`;
        window.location.href = smsUrl;
      }

      // Show success message
      setShowAlert({
        isOpen: true,
        type: 'success',
        title: 'Reminder Sent',
        message: leader.phone 
          ? 'The reminder has been saved to notes and Messages app opened.' 
          : 'The reminder has been saved to notes.'
      });
    } catch (error) {
      console.error('Error sending reminder:', error);
      throw error;
    }
  };

  const handleConnectPerson = async (_personName: string, _phone: string, _email: string, message: string) => {
    if (!leader || !user?.id) return;

    try {
      const openedMessages = await sendConnectReferral({
        leaderId,
        leaderPhone: leader.phone,
        userId: user.id,
        message,
      });

      setShowAlert({
        isOpen: true,
        type: 'success',
        title: 'Referral Saved',
        message: openedMessages
          ? 'The referral has been saved to notes and Messages app opened.' 
          : 'The referral has been saved to notes.'
      });
    } catch (error) {
      console.error('Error saving referral:', error);
      throw error; // Re-throw so modal can show error
    }
  };

  const handleSendSMS = () => {
    if (!leader) return;
    
    const phones: string[] = [];
    const names: string[] = [];
    
    if (leader.phone) {
      phones.push(leader.phone.replace(/\D/g, ''));
      names.push(leader.name.split(' ')[0]);
    }
    
    if (leader.additional_leader_phone) {
      phones.push(leader.additional_leader_phone.replace(/\D/g, ''));
      names.push(leader.additional_leader_name?.split(' ')[0] || 'there');
    }
    
    if (phones.length === 0) {
      setShowAlert({
        isOpen: true,
        type: 'warning',
        title: 'No Phone Number',
        message: 'No phone number available for this leader.'
      });
      return;
    }
    
    const greeting = names.length > 1 ? `Hi ${names.join(' and ')}!` : `Hi ${names[0]}!`;
    
    if (phones.length === 1) {
      // Single SMS
      const smsUrl = `sms:${phones[0]}?body=${encodeURIComponent(greeting)}`;
      window.open(smsUrl, '_blank');
    } else {
      // Multiple SMS - open each separately
      phones.forEach((phone, index) => {
        const individualGreeting = `Hi ${names[index]}!`;
        const smsUrl = `sms:${phone}?body=${encodeURIComponent(individualGreeting)}`;
        setTimeout(() => window.open(smsUrl, '_blank'), index * 100); // Slight delay to avoid conflicts
      });
    }
  };

  const handleCallLeader = () => {
    if (!leader) return;
    
    const phones: string[] = [];
    
    if (leader.phone) {
      phones.push(leader.phone.replace(/\D/g, ''));
    }
    
    if (leader.additional_leader_phone) {
      phones.push(leader.additional_leader_phone.replace(/\D/g, ''));
    }
    
    if (phones.length === 0) {
      setShowAlert({
        isOpen: true,
        type: 'warning',
        title: 'No Phone Number',
        message: 'No phone number available for this leader.'
      });
      return;
    }
    
    if (phones.length === 1) {
      // Single call
      const telUrl = `tel:${phones[0]}`;
      window.open(telUrl, '_self');
    } else {
      // Multiple phones - let user choose
      const primaryName = leader.name.split(' ')[0];
      const additionalName = leader.additional_leader_name?.split(' ')[0] || 'Additional Leader';
      const choice = window.confirm(`Choose who to call:\nOK = ${primaryName} (${leader.phone})\nCancel = ${additionalName} (${leader.additional_leader_phone})`);
      
      const selectedPhone = choice ? phones[0] : phones[1];
      const telUrl = `tel:${selectedPhone}`;
      window.open(telUrl, '_self');
    }
  };

  const handleContactClick = () => {
    const hasMainEmail = !!leader?.email;
    const hasMainPhone = !!leader?.phone;
    const hasAdditionalEmail = !!leader?.additional_leader_email;
    const hasAdditionalPhone = !!leader?.additional_leader_phone;
    
    const hasAnyEmail = hasMainEmail || hasAdditionalEmail;
    const hasAnyPhone = hasMainPhone || hasAdditionalPhone;
    
    if (!hasAnyEmail && !hasAnyPhone) {
      setShowAlert({
        isOpen: true,
        type: 'warning',
        title: 'No Contact Information',
        message: 'No email or phone number available for this leader.'
      });
      return;
    }
    
    // If both email and phone exist, show options
    if (hasAnyEmail && hasAnyPhone) {
      const choice = window.confirm('Choose contact method:\nOK = Email\nCancel = Phone');
      if (choice) {
        handleSendEmail();
      } else {
        handleCallLeader();
      }
    } else if (hasAnyEmail) {
      handleSendEmail();
    } else if (hasAnyPhone) {
      handleCallLeader();
    }
  };

  const handleToggleEmailReminders = async () => {
    if (!leader) return;
    const next = !leader.email_reminders_enabled;
    const { error } = await supabase
      .from('circle_leaders')
      .update({ email_reminders_enabled: next })
      .eq('id', leader.id);
    if (error) {
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: 'Update failed',
        message: error.message,
      });
      return;
    }
    setLeader((prev) => (prev ? { ...prev, email_reminders_enabled: next } : prev));
  };

  const getAdminToken = async (): Promise<string | null> => {
    const { data: sess } = await supabase.auth.getSession();
    return sess?.session?.access_token ?? null;
  };

  const loadCircleSummaryAccess = useCallback(async () => {
    if (!leaderId || !isAdmin) return;
    setIsLoadingCircleSummaryAccess(true);
    try {
      const token = await getAdminToken();
      if (!token) return;

      const res = await fetch(`/api/circle-leader-toolkit/sessions?leader_id=${leaderId}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === 'MIGRATION_REQUIRED') {
          setCircleSummaryAccess({
            enabled: false,
            blockedByStatus: false,
            migrationRequired: true,
            activeSessions: 0,
            lastSeenAt: null,
          });
          return;
        }
        throw new Error(data?.error || `Request failed (${res.status}).`);
      }
      setCircleSummaryAccess({
        enabled: !!data.enabled,
        blockedByStatus: !!data.blockedByStatus,
        migrationRequired: false,
        activeSessions: Number(data.activeSessions || 0),
        lastSeenAt: data.lastSeenAt || null,
      });
      setLeader((prev) =>
        prev ? { ...prev, circle_summary_access_enabled: !!data.enabled } : prev
      );
    } catch (e: unknown) {
      console.error('Failed to load Circle Summary access:', e);
    } finally {
      setIsLoadingCircleSummaryAccess(false);
    }
  }, [isAdmin, leaderId]);

  useEffect(() => {
    if (!leader?.id || !isAdmin) return;
    loadCircleSummaryAccess();
  }, [isAdmin, leader?.id, loadCircleSummaryAccess]);

  const handleToggleCircleSummaryAccess = async () => {
    if (!leader) return;
    const currentlyEnabled = circleSummaryAccess?.enabled ?? leader.circle_summary_access_enabled !== false;
    const next = !currentlyEnabled;
    setIsUpdatingCircleSummaryAccess(true);
    try {
      const token = await getAdminToken();
      if (!token) {
        setShowAlert({ isOpen: true, type: 'error', title: 'Not signed in', message: 'Please sign in again.' });
        return;
      }

      const res = await fetch('/api/circle-leader-toolkit/sessions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ leader_id: leader.id, enabled: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === 'MIGRATION_REQUIRED') {
          setCircleSummaryAccess({
            enabled: false,
            blockedByStatus: false,
            migrationRequired: true,
            activeSessions: 0,
            lastSeenAt: null,
          });
        }
        throw new Error(data?.error || `Request failed (${res.status}).`);
      }

      setCircleSummaryAccess({
        enabled: !!data.enabled,
        blockedByStatus: !!data.blockedByStatus,
        migrationRequired: false,
        activeSessions: Number(data.activeSessions || 0),
        lastSeenAt: data.lastSeenAt || null,
      });
      setLeader((prev) => (prev ? { ...prev, circle_summary_access_enabled: !!data.enabled } : prev));
      setShowAlert({
        isOpen: true,
        type: 'success',
        title: next ? 'Circle Summary Enabled' : 'Circle Summary Disabled',
        message: next
          ? `${leader.name} can sign in to Circle Summary again.`
          : `${leader.name}'s Circle Summary access is disabled. ${Number(data.revokedCount || 0)} active session${Number(data.revokedCount || 0) === 1 ? '' : 's'} revoked.`,
      });
    } catch (e: unknown) {
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: 'Update failed',
        message: errorMessage(e, 'Failed to update Circle Summary access.'),
      });
    } finally {
      setIsUpdatingCircleSummaryAccess(false);
    }
  };

  const requestCircleSummaryMagicLink = async () => {
    if (!leader) return;
    const { data: sess } = await supabase.auth.getSession();
    const token = sess?.session?.access_token;
    if (!token) throw new Error('Please sign in again.');

    const res = await fetch('/api/circle-leader-toolkit/admin-magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ leader_id: leader.id }),
    });
    const raw = await res.text();
    let data: {
      error?: string;
      url?: string;
      phone?: string | null;
      email?: string | null;
      smsBody?: string;
      expiresInDays?: number;
    } = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      // Non-JSON response (e.g. 404/502 HTML from Netlify mid-deploy)
    }
    if (!res.ok) {
      throw new Error(
        data.error ||
          (res.status === 404
            ? 'Endpoint not found — the latest version may still be deploying. Try again in a minute.'
            : `Request failed (${res.status}). Try again.`)
      );
    }
    if (!data.url) throw new Error('Could not generate Circle Summary link.');

    return {
      ...data,
      url: data.url,
    };
  };

  const handleSendMagicLink = async () => {
    if (!leader) return;
    setIsSendingMagicLink(true);
    try {
      const data = await requestCircleSummaryMagicLink();
      if (!data) return;

      const cleanPhone = (data.phone || '').replace(/\D/g, '');
      if (cleanPhone) {
        // Opens the user's SMS app pre-filled with the magic link
        const smsUrl = `sms:${cleanPhone}?body=${encodeURIComponent(data.smsBody || data.url)}`;
        window.location.href = smsUrl;
      } else {
        // No phone on file — copy to clipboard so the admin can paste it anywhere
        try {
          await navigator.clipboard.writeText(data.smsBody || data.url);
          setShowAlert({
            isOpen: true,
            type: 'success',
            title: 'Message copied',
            message:
              "No phone on file, so we copied the message to your clipboard. Paste it into a text or email to the leader.",
          });
        } catch {
          setShowAlert({
            isOpen: true,
            type: 'info',
            title: 'Toolkit message',
            message: data.smsBody || data.url,
          });
        }
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Try again.';
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: message === 'Please sign in again.' ? 'Not signed in' : 'Send failed',
        message,
      });
    } finally {
      setIsSendingMagicLink(false);
    }
  };

  const handleOpenCircleSummaryPage = async () => {
    if (!leader) return;
    // Open the tab synchronously so popup blockers don't kill it after the fetch.
    const pending = window.open('about:blank', '_blank');
    setIsOpeningCircleSummary(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess?.session?.access_token;
      if (!token) {
        if (pending) pending.close();
        setShowAlert({ isOpen: true, type: 'error', title: 'Not signed in', message: 'Please sign in again.' });
        return;
      }
      const res = await fetch('/api/circle-leader-toolkit/admin-magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        // selfHosted keeps the auto-login link on this RADIUS origin so the
        // session token is verified where it was signed — guaranteed sign-in.
        body: JSON.stringify({ leader_id: leader.id, selfHosted: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        if (pending) pending.close();
        setShowAlert({
          isOpen: true,
          type: 'error',
          title: 'Could not open Circle Summary',
          message: data?.error || `Request failed (${res.status}). Try again.`,
        });
        return;
      }
      if (pending) {
        pending.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
    } catch (e: any) {
      if (pending) pending.close();
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: 'Open failed',
        message: e?.message || 'Try again.',
      });
    } finally {
      setIsOpeningCircleSummary(false);
    }
  };

  const handleRestartCircleToolkitOnboarding = async () => {
    if (!leader) return;
    const confirmed = window.confirm(
      `Restart Circles Toolkit onboarding for ${leader.name}?\n\nThe next time they open the Toolkit, they will see setup, notifications, and the practice summary again.`
    );
    if (!confirmed) return;

    setIsRestartingCircleToolkitOnboarding(true);
    try {
      const token = await getAdminToken();
      if (!token) {
        setShowAlert({ isOpen: true, type: 'error', title: 'Not signed in', message: 'Please sign in again.' });
        return;
      }

      const res = await fetch('/api/circle-leader-toolkit/onboarding/admin', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ leader_id: leader.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status}). Try again.`);
      }

      setShowAlert({
        isOpen: true,
        type: 'success',
        title: 'Onboarding restarted',
        message: `${leader.name} will see Circles Toolkit onboarding the next time they open the Toolkit.`,
      });
    } catch (e: unknown) {
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: 'Could not restart onboarding',
        message: errorMessage(e, 'Failed to restart Circles Toolkit onboarding.'),
      });
    } finally {
      setIsRestartingCircleToolkitOnboarding(false);
    }
  };

  // ── Teams Toolkit admin links (host-team leaders) ──────────────────────────
  // Mirror the Circle Leader Toolkit handlers above, but target the Teams
  // Toolkit auto-login route. Reuse the shared loading flags — a leader is
  // either a circle or a host_team leader, so only one toolkit card renders.
  const requestTeamsToolkitMagicLink = async () => {
    if (!leader) return;
    const { data: sess } = await supabase.auth.getSession();
    const token = sess?.session?.access_token;
    if (!token) throw new Error('Please sign in again.');

    const res = await fetch('/api/teams-toolkit/admin-magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ leader_id: leader.id }),
    });
    const raw = await res.text();
    let data: { error?: string; url?: string; phone?: string | null; email?: string | null; smsBody?: string } = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      // Non-JSON response (e.g. 404/502 HTML from Netlify mid-deploy)
    }
    if (!res.ok) {
      throw new Error(
        data.error ||
          (res.status === 404
            ? 'Endpoint not found — the latest version may still be deploying. Try again in a minute.'
            : `Request failed (${res.status}). Try again.`)
      );
    }
    if (!data.url) throw new Error('Could not generate Teams Toolkit link.');
    return { ...data, url: data.url };
  };

  const handleSendTeamsToolkitLink = async () => {
    if (!leader) return;
    setIsSendingMagicLink(true);
    try {
      const data = await requestTeamsToolkitMagicLink();
      if (!data) return;

      const cleanPhone = (data.phone || '').replace(/\D/g, '');
      if (cleanPhone) {
        window.location.href = `sms:${cleanPhone}?body=${encodeURIComponent(data.smsBody || data.url)}`;
      } else {
        try {
          await navigator.clipboard.writeText(data.smsBody || data.url);
          setShowAlert({
            isOpen: true,
            type: 'success',
            title: 'Message copied',
            message:
              "No phone on file, so we copied the message to your clipboard. Paste it into a text or email to the leader.",
          });
        } catch {
          setShowAlert({ isOpen: true, type: 'info', title: 'Toolkit message', message: data.smsBody || data.url });
        }
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Try again.';
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: message === 'Please sign in again.' ? 'Not signed in' : 'Send failed',
        message,
      });
    } finally {
      setIsSendingMagicLink(false);
    }
  };

  const handleOpenTeamsToolkit = async () => {
    if (!leader) return;
    const pending = window.open('about:blank', '_blank');
    setIsOpeningCircleSummary(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess?.session?.access_token;
      if (!token) {
        if (pending) pending.close();
        setShowAlert({ isOpen: true, type: 'error', title: 'Not signed in', message: 'Please sign in again.' });
        return;
      }
      const res = await fetch('/api/teams-toolkit/admin-magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ leader_id: leader.id, selfHosted: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        if (pending) pending.close();
        setShowAlert({
          isOpen: true,
          type: 'error',
          title: 'Could not open Teams Toolkit',
          message: data?.error || `Request failed (${res.status}). Try again.`,
        });
        return;
      }
      if (pending) pending.location.href = data.url;
      else window.location.href = data.url;
    } catch (e: any) {
      if (pending) pending.close();
      setShowAlert({ isOpen: true, type: 'error', title: 'Open failed', message: e?.message || 'Try again.' });
    } finally {
      setIsOpeningCircleSummary(false);
    }
  };

  // Follow-up handlers
  const handleFollowUpClick = () => {
    if (!leader) return;

    if (leader.follow_up_required) {
      // Already enabled — ask if they want to turn it off
      setShowClearFollowUpConfirm(true);
    } else {
      // Not enabled — show date picker to set a follow-up
      setFollowUpDateValue('');
      setFollowUpTimeValue('');
      setFollowUpNoteValue('');
      setShowFollowUpDateModal(true);
    }
  };

  const handleFollowUpSave = async () => {
    if (!leader || !followUpDateValue) return;

    setIsUpdatingFollowUp(true);
    try {
      const { error } = await supabase
        .from('circle_leaders')
        .update({
          follow_up_required: true,
          follow_up_date: followUpDateValue,
          follow_up_time: followUpTimeValue || null,
          follow_up_note: followUpNoteValue.trim() || null,
        })
        .eq('id', leaderId);

      if (!error) {
        // Update local state
        setLeader(prev => prev ? {
          ...prev,
          follow_up_required: true,
          follow_up_date: followUpDateValue,
          follow_up_time: followUpTimeValue || undefined,
          follow_up_note: followUpNoteValue.trim() || undefined,
        } : null);
        setShowFollowUpDateModal(false);

        // Create follow-up todo
        if (user?.id) {
          try {
            // First, clean up any old completed follow-up todos for this leader
            await supabase
              .from('todo_items')
              .delete()
              .eq('user_id', user.id)
              .eq('linked_leader_id', leaderId)
              .eq('todo_type', 'follow_up')
              .eq('completed', true);

            const { data: existingTodos } = await supabase
              .from('todo_items')
              .select('id')
              .eq('user_id', user.id)
              .eq('linked_leader_id', leaderId)
              .eq('todo_type', 'follow_up')
              .eq('completed', false);

            if (existingTodos && existingTodos.length > 0) {
              const { error: updateErr } = await supabase
                .from('todo_items')
                .update({ due_date: followUpDateValue })
                .eq('id', existingTodos[0].id);
              if (updateErr) console.error('Error updating follow-up todo:', updateErr);
            } else {
              const { error: insertErr } = await supabase
                .from('todo_items')
                .insert({
                  user_id: user.id,
                  text: `Follow up with ${leader.name}`,
                  completed: false,
                  due_date: followUpDateValue,
                  todo_type: 'follow_up',
                  linked_leader_id: leaderId
                });
              if (insertErr) console.error('Error inserting follow-up todo:', insertErr);
            }
          } catch (todoError) {
            console.error('Error creating follow-up todo:', todoError);
          }
        }

        // Add timeline note including the follow-up message entered in the modal
        const enabledNoteSuffix = followUpNoteValue.trim()
          ? ` Follow-up note: ${followUpNoteValue.trim()}`
          : '';
        await supabase
          .from('notes')
          .insert([
            {
              circle_leader_id: leaderId,
              content: `Follow-up enabled with date ${followUpDateValue}.${enabledNoteSuffix}`,
              created_by: user?.id || null,
            },
          ]);

        setSavedFollowUpDate(followUpDateValue);
        setSavedFollowUpTime(followUpTimeValue);
        setShowAddToBoardModal(true);
      } else {
        console.error('Error setting follow-up:', error);
        setShowAlert({ isOpen: true, type: 'error', title: 'Update Failed', message: 'Failed to set follow-up. Please try again.' });
      }
    } catch (error) {
      console.error('Error setting follow-up:', error);
      setShowAlert({ isOpen: true, type: 'error', title: 'Update Failed', message: 'Failed to set follow-up. Please try again.' });
    } finally {
      setIsUpdatingFollowUp(false);
    }
  };

  const handleClearFollowUp = async () => {
    if (!leader) return;

    setIsUpdatingFollowUp(true);
    setShowClearFollowUpConfirm(false);
    try {
      const { error } = await supabase
        .from('circle_leaders')
        .update({ follow_up_required: false, follow_up_date: null, follow_up_note: null })
        .eq('id', leaderId);

      if (!error) {
        setLeader(prev => prev ? { ...prev, follow_up_required: false, follow_up_date: undefined, follow_up_note: undefined } : null);

        // Add system note
        await supabase
          .from('notes')
          .insert([{ circle_leader_id: leaderId, content: 'Follow-up cleared.', created_by: user?.id || null }]);

        setShowAlert({ isOpen: true, type: 'success', title: 'Follow-Up Cleared', message: `Follow-up for ${leader.name} has been cleared.` });
      } else {
        console.error('Error clearing follow-up:', error);
        setShowAlert({ isOpen: true, type: 'error', title: 'Update Failed', message: 'Failed to clear follow-up. Please try again.' });
      }
    } catch (error) {
      console.error('Error clearing follow-up:', error);
      setShowAlert({ isOpen: true, type: 'error', title: 'Update Failed', message: 'Failed to clear follow-up. Please try again.' });
    } finally {
      setIsUpdatingFollowUp(false);
    }
  };

  const handleFollowUpDetailsChange = async (newDate: string, newNote: string, newTime?: string) => {
    if (!leader) return;

    try {
      const { error } = await supabase
        .from('circle_leaders')
        .update({
          follow_up_date: newDate || null,
          follow_up_time: newTime || null,
          follow_up_note: newNote.trim() || null,
        })
        .eq('id', leaderId);

      if (!error) {
        // Update local state
        setLeader(prev => prev ? {
          ...prev,
          follow_up_date: newDate || undefined,
          follow_up_time: newTime || undefined,
          follow_up_note: newNote.trim() || undefined,
        } : null);
        setShowFollowUpDateModal(false);
        
        // Sync follow-up todo: create if missing, update due_date if exists
        if (user?.id) {
          try {
            // First, clean up any old completed follow-up todos for this leader
            await supabase
              .from('todo_items')
              .delete()
              .eq('user_id', user.id)
              .eq('linked_leader_id', leaderId)
              .eq('todo_type', 'follow_up')
              .eq('completed', true);

            // Check if a follow-up todo already exists for this leader
            const { data: existingTodos } = await supabase
              .from('todo_items')
              .select('id')
              .eq('user_id', user.id)
              .eq('linked_leader_id', leaderId)
              .eq('todo_type', 'follow_up')
              .eq('completed', false);

            if (newDate) {
              if (existingTodos && existingTodos.length > 0) {
                // Update the existing todo's due_date
                const { error: updateErr } = await supabase
                  .from('todo_items')
                  .update({ due_date: newDate })
                  .eq('id', existingTodos[0].id);
                if (updateErr) console.error('Error updating follow-up todo:', updateErr);
              } else {
                // Create a new follow-up todo
                const { error: insertErr } = await supabase
                  .from('todo_items')
                  .insert({
                    user_id: user.id,
                    text: `Follow up with ${leader.name}`,
                    completed: false,
                    due_date: newDate,
                    todo_type: 'follow_up',
                    linked_leader_id: leaderId
                  });
                if (insertErr) console.error('Error inserting follow-up todo:', insertErr);
              }
            }
          } catch (todoError) {
            console.error('Error syncing follow-up todo:', todoError);
            // Non-critical — don't block the main flow
          }
        }

        // Add a note about the date change
        const dateText = newDate ? `set to ${newDate}` : 'cleared';
        const noteText = newNote.trim()
          ? ` Follow-up note: ${newNote.trim()}`
          : ' Follow-up note cleared.';
        await supabase
          .from('notes')
          .insert([
            {
              circle_leader_id: leaderId,
              content: `Follow-up date ${dateText}.${noteText}`,
              created_by: user?.id || null
            }
          ]);

      } else {
        console.error('Error updating follow-up date:', error);
        setShowAlert({
          isOpen: true,
          type: 'error',
          title: 'Update Failed',
          message: 'Failed to update follow-up date. Please try again.'
        });
      }
    } catch (error) {
      console.error('Error updating follow-up date:', error);
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: 'Update Failed',
        message: 'Failed to update follow-up date. Please try again.'
      });
    }
  };

  const handleEditLeader = () => {
    if (!leader) return;
    
    setIsEditing(true);
    const editData: Partial<CircleLeader> = {
      name: leader.name,
      email: leader.email,
      phone: leader.phone,
      campus: leader.campus,
      location: leader.location || '',
      acpd: leader.acpd,
      status: leader.status,
      day: leader.day,
      time: leader.time,
      frequency: leader.frequency,
      meeting_start_date: leader.meeting_start_date,
      circle_type: leader.circle_type as CircleLeader['circle_type'],
      circle_location: leader.circle_location || '',
      follow_up_required: leader.follow_up_required,
      follow_up_date: leader.follow_up_date,
      circle_name: leader.circle_name || leader.name || '',
      team_name: leader.team_name || '',
      director: leader.director || '',
      ccb_group_name: leader.ccb_group_name || '',
      ccb_profile_link: leader.ccb_profile_link,
      ccb_group_id: leader.ccb_group_id || extractCcbGroupId(leader.ccb_profile_link) || '',
      leader_ccb_profile_link: leader.leader_ccb_profile_link || '',
      birthday: leader.birthday || '',
      additional_leader_name: leader.additional_leader_name,
      additional_leader_phone: leader.additional_leader_phone,
      additional_leader_email: leader.additional_leader_email,
      additional_leader_birthday: leader.additional_leader_birthday || '',
      additional_leader_ccb_profile_link: leader.additional_leader_ccb_profile_link || '',
      check_in_cadence: leader.check_in_cadence || 'none',
    };
    
    setEditedLeader(editData);
    setCcbIndividualIdInput(extractCcbIndividualId(leader.leader_ccb_profile_link) || '');
    setAdditionalCcbIndividualIdInput(extractCcbIndividualId(leader.additional_leader_ccb_profile_link) || '');
    setCcbEventIdsInput((leader.ccb_event_ids || []).join(', '));
  };

  // Clears every additional-leader field at once. Used when someone steps down —
  // wiping the name alone would leave their phone/email in bulk messaging and
  // their birthday on the birthday list.
  const handleRemoveAdditionalLeader = () => {
    setEditedLeader(prev => ({
      ...prev,
      additional_leader_name: '',
      additional_leader_phone: '',
      additional_leader_email: '',
      additional_leader_birthday: '',
      additional_leader_ccb_profile_link: '',
    }));
    setAdditionalCcbIndividualIdInput('');
  };

  const handleSaveLeader = async () => {
    if (!leader || !editedLeader) return;

    setIsSavingLeader(true);
    setLeaderError('');

    // Derive the leader's CCB profile link from the individual ID override.
    const individualId = extractCcbIndividualId(ccbIndividualIdInput);
    const leaderProfileLink = individualId
      ? `${CCB_BASE_URL}/goto/individuals/${individualId}`
      : (editedLeader.leader_ccb_profile_link || null);
    const additionalIndividualId = extractCcbIndividualId(additionalCcbIndividualIdInput);
    const additionalLeaderProfileLink = additionalIndividualId
      ? `${CCB_BASE_URL}/goto/individuals/${additionalIndividualId}`
      : (editedLeader.additional_leader_ccb_profile_link || null);
    // Parse the comma/space-separated event IDs into a clean numeric array.
    const eventIds = ccbEventIdsInput
      .split(/[\s,]+/)
      .map(s => s.trim())
      .filter(s => /^\d+$/.test(s));
    // Derive the circle/group link from the group ID.
    const groupIdVal = editedLeader.ccb_group_id || null;
    const groupProfileLink = groupIdVal
      ? `${CCB_BASE_URL}/group_detail.php?group_id=${groupIdVal}`
      : null;

    try {
      const { data, error } = await supabase
        .from('circle_leaders')
        .update({
          circle_name: editedLeader.circle_name || editedLeader.name || null,
          team_name: editedLeader.team_name || null,
          director: editedLeader.director || null,
          name: editedLeader.name,
          email: editedLeader.email || null,
          phone: editedLeader.phone || null,
          campus: editedLeader.campus || null,
          location: editedLeader.location || null,
          acpd: editedLeader.acpd || null,
          status: editedLeader.status || 'active',
          day: editedLeader.day || null,
          time: editedLeader.time || null,
          frequency: editedLeader.frequency || null,
          meeting_start_date: editedLeader.meeting_start_date || null,
          circle_type: editedLeader.circle_type || null,
          circle_location: editedLeader.circle_location || null,
          follow_up_required: editedLeader.follow_up_required || false,
          follow_up_date: editedLeader.follow_up_date || null,
          ccb_profile_link: groupProfileLink,
          ccb_group_id: groupIdVal,
          ccb_group_name: editedLeader.ccb_group_name || null,
          ccb_event_ids: eventIds.length > 0 ? eventIds : null,
          leader_ccb_profile_link: leaderProfileLink,
          birthday: editedLeader.birthday || null,
          additional_leader_name: editedLeader.additional_leader_name || null,
          additional_leader_phone: editedLeader.additional_leader_phone || null,
          additional_leader_email: editedLeader.additional_leader_email || null,
          additional_leader_birthday: editedLeader.additional_leader_birthday || null,
          additional_leader_ccb_profile_link: additionalLeaderProfileLink,
          check_in_cadence: editedLeader.check_in_cadence || 'none',
        })
        .eq('id', leaderId)
        .select()
        .single();

      if (data && !error) {
        setLeader(data);
        setIsEditing(false);
        setEditedLeader({});
        
        // Add a note about the update
        await supabase
          .from('notes')
          .insert([
            {
              circle_leader_id: leaderId,
              content: 'Circle Leader information updated.',
              created_by: user?.id || null
            }
          ]);

      } else {
        console.error('Error updating leader:', error);
        setLeaderError(
          error?.message
            ? `Failed to update leader information: ${error.message}`
            : 'Failed to update leader information. Please try again.'
        );
        setTimeout(() => setLeaderError(''), 8000);
      }
    } catch (error) {
      console.error('Error updating leader:', error);
      setLeaderError('Failed to update leader information. Please try again.');
      setTimeout(() => setLeaderError(''), 5000);
    } finally {
      setIsSavingLeader(false);
    }
  };

  const handleCancelLeaderEdit = () => {
    setIsEditing(false);
    setEditedLeader({});
    setLeaderError('');
  };

  // Step 1: ask CCB what would change (no write), then show a confirm modal.
  const handleResyncCcb = async () => {
    if (!leader) return;
    const groupId = editedLeader.ccb_group_id ?? leader.ccb_group_id;
    if (!groupId) {
      setLeaderError('Set a CCB Group ID before re-syncing.');
      setTimeout(() => setLeaderError(''), 6000);
      return;
    }

    setIsResyncing(true);
    setLeaderError('');
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess?.session?.access_token;
      const res = await fetch(`/api/circle-leaders/${leaderId}/resync-ccb`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

      if (!json.changes || json.changes.length === 0) {
        setShowAlert({ isOpen: true, type: 'info', title: 'Already up to date', message: 'CCB has no new data for this circle.' });
        return;
      }
      setResyncPreview({ changes: json.changes, values: json.values });
      setResyncSelected(new Set(json.changes.map((c: { field: string }) => c.field)));
    } catch (err: any) {
      setLeaderError(err.message || 'Re-sync failed.');
      setTimeout(() => setLeaderError(''), 8000);
    } finally {
      setIsResyncing(false);
    }
  };

  // Step 2: user confirmed — write the previewed values.
  const applyResync = async () => {
    if (!resyncPreview || resyncSelected.size === 0) return;
    setIsResyncing(true);
    try {
      const apply = Object.fromEntries(
        Object.entries(resyncPreview.values).filter(([field]) => resyncSelected.has(field))
      );
      const { data: sess } = await supabase.auth.getSession();
      const token = sess?.session?.access_token;
      const res = await fetch(`/api/circle-leaders/${leaderId}/resync-ccb`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ apply }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

      const u = json.leader || {};
      setLeader(prev => (prev ? { ...prev, ...u } : prev));
      setEditedLeader(prev => ({
        ...prev,
        name: u.name ?? prev.name,
        day: u.day ?? prev.day,
        time: u.time ?? prev.time,
        frequency: u.frequency ?? prev.frequency,
        location: u.location ?? prev.location,
        campus: u.campus ?? prev.campus,
        circle_type: (u.circle_type ?? prev.circle_type) as CircleLeader['circle_type'],
        circle_location: u.circle_location ?? prev.circle_location,
        email: u.email ?? prev.email,
        phone: u.phone ?? prev.phone,
        birthday: u.birthday ?? prev.birthday,
        ccb_group_name: u.ccb_group_name ?? prev.ccb_group_name,
        leader_ccb_profile_link: u.leader_ccb_profile_link ?? prev.leader_ccb_profile_link,
      }));
      if (u.leader_ccb_profile_link) {
        setCcbIndividualIdInput(extractCcbIndividualId(u.leader_ccb_profile_link) || '');
      }
      setResyncPreview(null);
      setShowAlert({ isOpen: true, type: 'success', title: 'Synced from CCB', message: 'Circle details updated from CCB.' });
    } catch (err: any) {
      setLeaderError(err.message || 'Re-sync failed.');
      setResyncPreview(null);
      setTimeout(() => setLeaderError(''), 8000);
    } finally {
      setIsResyncing(false);
    }
  };

  // Delete leader functionality
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingLeader, setIsDeletingLeader] = useState(false);

  const handleDeleteLeader = async () => {
    if (!leader) return;

    setIsDeletingLeader(true);
    try {
      // First delete all notes associated with the leader
      const { error: notesError } = await supabase
        .from('notes')
        .delete()
        .eq('circle_leader_id', leaderId);

      if (notesError) {
        throw new Error('Failed to delete associated notes');
      }

      // Then delete the leader
      const { error: leaderError } = await supabase
        .from('circle_leaders')
        .delete()
        .eq('id', leaderId);

      if (leaderError) {
        throw new Error('Failed to delete circle leader');
      }

      // Success - redirect to dashboard
      setShowAlert({
        isOpen: true,
        type: 'success',
        title: 'Circle Leader Deleted',
        message: 'The circle leader has been successfully deleted.'
      });

      // Redirect after a short delay
      setTimeout(() => {
        window.location.href = '/boards';
      }, 2000);

    } catch (error) {
      console.error('Error deleting leader:', error);
      setShowAlert({
        isOpen: true,
        type: 'error',
        title: 'Delete Failed',
        message: 'Failed to delete circle leader. Please try again.'
      });
    } finally {
      setIsDeletingLeader(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleLeaderFieldChange = (field: keyof CircleLeader, value: string | boolean) => {
    setEditedLeader(prev => {
      const updated = { ...prev, [field]: value };
      // Auto-extract CCB Group ID when profile link changes
      if (field === 'ccb_profile_link' && typeof value === 'string') {
        const ccbGroupId = extractCcbGroupId(value);
        if (ccbGroupId) {
          updated.ccb_group_id = ccbGroupId;
        }
      }
      return updated;
    });
  };

  if (isLoading) {
    return (
      <ProtectedRoute>
        <CircleLeaderProfileSkeleton />
      </ProtectedRoute>
    );
  }

  if (!leader) {
    return (
      <ProtectedRoute>
        <div className="min-h-screen bg-gray-50 dark:bg-[#0f1117] flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Leader Not Found</h1>
            <p className="text-gray-600 dark:text-gray-400 mb-4">The requested Circle Leader could not be found.</p>
            <a href="/boards" className="text-blue-600 dark:text-blue-400 hover:underline">
              Return to Boards
            </a>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  const isHostTeam = leader?.leader_type === 'host_team';
  // Any additional-leader data at all keeps the card visible, so a leftover phone
  // or birthday can be cleared even when the name is already blank.
  const hasAdditionalLeader = !!(
    leader.additional_leader_name ||
    leader.additional_leader_phone ||
    leader.additional_leader_email ||
    leader.additional_leader_birthday ||
    leader.additional_leader_ccb_profile_link
  );
  const circleSummaryBlockedByStatus =
    circleSummaryAccess?.blockedByStatus ?? ['archive', 'archived'].includes((leader.status || '').toLowerCase());
  const circleSummaryMigrationRequired = circleSummaryAccess?.migrationRequired === true;
  const circleSummaryEnabled =
    !circleSummaryMigrationRequired &&
    !circleSummaryBlockedByStatus &&
    (circleSummaryAccess?.enabled ?? leader.circle_summary_access_enabled !== false);
  const circleSummaryActiveSessions = circleSummaryAccess?.activeSessions ?? 0;
  const circleSummaryLastSeen = circleSummaryAccess?.lastSeenAt
    ? formatDateTime(circleSummaryAccess.lastSeenAt)
    : null;

  const renderCircleSummaryAccessControl = () => (
    <LeaderAccessControl
      circleSummaryEnabled={circleSummaryEnabled}
      circleSummaryMigrationRequired={circleSummaryMigrationRequired}
      circleSummaryBlockedByStatus={circleSummaryBlockedByStatus}
      circleSummaryActiveSessions={circleSummaryActiveSessions}
      circleSummaryLastSeen={circleSummaryLastSeen}
      isLoadingCircleSummaryAccess={isLoadingCircleSummaryAccess}
      isUpdatingCircleSummaryAccess={isUpdatingCircleSummaryAccess}
      handleToggleCircleSummaryAccess={handleToggleCircleSummaryAccess}
    />
  );

  const renderCircleToolkitOnboardingTrigger = () => (
    <CircleToolkitOnboardingTrigger
      circleSummaryEnabled={circleSummaryEnabled}
      circleSummaryMigrationRequired={circleSummaryMigrationRequired}
      isRestartingCircleToolkitOnboarding={isRestartingCircleToolkitOnboarding}
      handleRestartCircleToolkitOnboarding={handleRestartCircleToolkitOnboarding}
    />
  );

  const renderTeamsToolkitAdminCard = (desktop = false) => (
    <TeamsToolkitAdminCard
      desktop={desktop}
      leader={leader}
      circleSummaryEnabled={circleSummaryEnabled}
      isSendingMagicLink={isSendingMagicLink}
      isOpeningCircleSummary={isOpeningCircleSummary}
      handleSendTeamsToolkitLink={handleSendTeamsToolkitLink}
      handleOpenTeamsToolkit={handleOpenTeamsToolkit}
      handleToggleEmailReminders={handleToggleEmailReminders}
      accessControl={renderCircleSummaryAccessControl()}
    />
  );

  const circleToolkitProps = {
    leader,
    circleSummaryEnabled,
    isSendingMagicLink,
    isOpeningCircleSummary,
    handleSendMagicLink,
    handleOpenCircleSummaryPage,
    handleToggleEmailReminders,
    accessControl: renderCircleSummaryAccessControl(),
    onboardingTrigger: renderCircleToolkitOnboardingTrigger(),
  };

  const quickActionsProps = {
    leader,
    leaderId,
    isHostTeam,
    isUpdatingFollowUp,
    rosterCount,
    handleFollowUpClick,
    setFollowUpDateValue,
    setFollowUpTimeValue,
    setFollowUpNoteValue,
    setShowFollowUpDateModal,
    setShowLogConnectionModal,
    setShowConnectPersonModal,
    setShowInvitePersonModal,
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-gray-50 dark:bg-[#0f1117]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* Header */}
        <ProfileHeader
          leader={leader}
          leaderId={leaderId}
          isEditing={isEditing}
          isHostTeam={isHostTeam}
          editedLeader={editedLeader}
          isSavingLeader={isSavingLeader}
          isResyncing={isResyncing}
          lastConnection={lastConnection}
          lastConnectionLoaded={lastConnectionLoaded}
          handleSaveLeader={handleSaveLeader}
          handleCancelLeaderEdit={handleCancelLeaderEdit}
          handleResyncCcb={handleResyncCcb}
          handleEditLeader={handleEditLeader}
          setShowDeleteConfirm={setShowDeleteConfirm}
        />

        {/* Editing mode sticky footer — mobile only, so Save/Cancel are always reachable */}
        {isEditing && (
          <ProfileEditFooter
            editedLeader={editedLeader}
            isSavingLeader={isSavingLeader}
            handleSaveLeader={handleSaveLeader}
            handleCancelLeaderEdit={handleCancelLeaderEdit}
            setShowDeleteConfirm={setShowDeleteConfirm}
          />
        )}

        {/* Mobile Quick Actions - Show on mobile only, right after the name */}
        <div className="lg:hidden mb-6 space-y-4">
          {/* Teams Toolkit - Mobile (host-team leaders only) */}
          {isHostTeam && isTeamsToolkitEnabled() && renderTeamsToolkitAdminCard()}

          {/* Circle Leader Toolkit - Mobile (circle leaders only) */}
          {!isHostTeam && <CircleLeaderToolkitCard {...circleToolkitProps} />}

          {/* Quick Actions - Mobile */}
          <QuickActionsCard {...quickActionsProps} />

        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Profile Info */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* Circle / Team Info */}
            <CircleInfoSection
              leader={leader}
              editedLeader={editedLeader}
              isEditing={isEditing}
              isHostTeam={isHostTeam}
              leaderError={leaderError}
              statuses={statuses}
              circleTypes={circleTypes}
              frequencies={frequencies}
              campuses={campuses}
              directors={directors}
              hostTeamDirectors={hostTeamDirectors}
              ccbEventIdsInput={ccbEventIdsInput}
              setCcbEventIdsInput={setCcbEventIdsInput}
              handleLeaderFieldChange={handleLeaderFieldChange}
            />

            {/* Primary Leader */}
            <PrimaryLeaderSection
              leader={leader}
              editedLeader={editedLeader}
              isEditing={isEditing}
              isHostTeam={isHostTeam}
              ccbIndividualIdInput={ccbIndividualIdInput}
              setCcbIndividualIdInput={setCcbIndividualIdInput}
              handleLeaderFieldChange={handleLeaderFieldChange}
              setPhoneActionModal={setPhoneActionModal}
              openEmailLink={openEmailLink}
            />

            {/* Additional Leader — only for circles, and only once someone is set
                (or while editing, so one can be added or cleared out). */}
            {!isHostTeam && (hasAdditionalLeader || isEditing) && (
              <AdditionalLeaderSection
                leader={leader}
                editedLeader={editedLeader}
                isEditing={isEditing}
                additionalCcbIndividualIdInput={additionalCcbIndividualIdInput}
                setAdditionalCcbIndividualIdInput={setAdditionalCcbIndividualIdInput}
                handleLeaderFieldChange={handleLeaderFieldChange}
                handleRemoveAdditionalLeader={handleRemoveAdditionalLeader}
                setPhoneActionModal={setPhoneActionModal}
                openEmailLink={openEmailLink}
              />
            )}

          </div>

          {/* Sidebar */}
          <div className="flex flex-col gap-6 h-full">
            {/* Teams Toolkit - Desktop Only (host-team leaders only) */}
            {isHostTeam && isTeamsToolkitEnabled() && renderTeamsToolkitAdminCard(true)}

            {/* Circle Leader Toolkit - Desktop Only (circle leaders only) */}
            {!isHostTeam && <CircleLeaderToolkitCard desktop {...circleToolkitProps} />}

            {/* Quick Actions - Desktop Only */}
            <QuickActionsCard desktop {...quickActionsProps} />

            {/* Leader Health Snapshot - Desktop sidebar (circle leaders only) — hidden until ready for ACPDs */}
            {false && !isHostTeam && <HealthSnapshotSidebarCard leaderId={leaderId} latestHealth={latestHealth} />}

            {/* Scorecard Summary - Desktop sidebar (circle leaders only) — hidden until ready for ACPDs */}
            {false && !isHostTeam && <ScorecardSidebarCard leaderId={leaderId} scorecardSummary={scorecardSummary} />}
          </div>
        </div>

        {/* Attendance Trends Section (circle leaders only) */}
        {leader && !isHostTeam && (
          <div className="mt-6">
            <div className="bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass p-4 sm:p-6">
              <AttendanceTrends leaderId={leaderId} leaderName={leader.ccb_group_name || leader.circle_name || leader.name} meetingDay={leader.day} refreshKey={attendanceRefreshKey} rosterCount={rosterCount} />
              {/* Event Summary action buttons */}
              <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-zinc-200 dark:border-zinc-700">
                <button
                  type="button"
                  onClick={() => setShowEventExplorerModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 text-slate-200 hover:bg-zinc-700/50 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-medium transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                  </svg>
                  Pull Event Summary
                </button>
                <button
                  type="button"
                  onClick={() => setShowEventSummaryReminderModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 text-slate-200 hover:bg-zinc-700/50 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm font-medium transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                  Send Reminder
                </button>
              </div>
            </div>
          </div>
        )}

        {/* AI Circle Summary (ACPD-only, circle leaders only) */}
        {leader && !isHostTeam && isAdmin() && (
          <div className="mt-6">
            <div className="bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass p-4 sm:p-6">
              <CircleAiSummary leaderId={leaderId} refreshKey={attendanceRefreshKey} />
            </div>
          </div>
        )}

        </div>

        {/* Leader Health Snapshot - Mobile (circle leaders only) — hidden until ready for ACPDs */}
        {false && !isHostTeam && <HealthSnapshotMobileCard leaderId={leaderId} latestHealth={latestHealth} />}

        {/* Scorecard Summary - Mobile (bottom of page, circle leaders only) — hidden until ready for ACPDs */}
        {false && !isHostTeam && <ScorecardMobileCard leaderId={leaderId} scorecardSummary={scorecardSummary} />}
        </div>

      {/* Call or Text modal */}
      {phoneActionModal && (
        <PhoneActionModal
          phoneActionModal={phoneActionModal}
          setPhoneActionModal={setPhoneActionModal}
          callNumber={callNumber}
          textNumber={textNumber}
        />
      )}

      {/* Alert Modal */}
      <AlertModal
        isOpen={showAlert.isOpen}
        onClose={() => setShowAlert({ ...showAlert, isOpen: false })}
        type={showAlert.type}
        title={showAlert.title}
        message={showAlert.message}
      />

      {/* Log Connection Modal */}
      <LogConnectionModal
        isOpen={showLogConnectionModal}
        onClose={() => setShowLogConnectionModal(false)}
        circleLeaderId={leader?.id || 0}
        circleLeaderName={leader?.name || ''}
        onConnectionLogged={() => {
          loadLastConnection();
          setShowAlert({
            isOpen: true,
            type: 'success',
            title: 'Connection Logged',
            message: 'Connection has been successfully logged.'
          });
        }}
      />

      {/* Connect Person Modal */}
      <ConnectPersonModal
        isOpen={showConnectPersonModal}
        onClose={() => setShowConnectPersonModal(false)}
        leaderName={leader?.name || ''}
        currentUserName={user?.name || ''}
        onSend={handleConnectPerson}
      />

      {/* Invite a Person Modal */}
      <InviteToCircleModal
        isOpen={showInvitePersonModal}
        onClose={() => setShowInvitePersonModal(false)}
        circle={{
          leaderName: leader?.name || '',
          campus: leader?.campus,
          day: leader?.day,
          time: leader?.time,
          frequency: leader?.frequency,
          location: leader?.location,
          acpdName: leader?.acpd,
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

      {/* Event Summary Reminder Modal */}
      <EventSummaryReminderModal
        isOpen={showEventSummaryReminderModal}
        onClose={() => setShowEventSummaryReminderModal(false)}
        leaderName={leader?.name || ''}
        sentMessages={sentReminderMessages}
        onSend={handleSendEventSummaryReminder}
        canIncludeCircleSummaryLink={circleSummaryEnabled}
        circleSummaryLinkUnavailableReason={
          circleSummaryMigrationRequired
            ? 'Circle Summary link requires the latest access migration.'
            : circleSummaryBlockedByStatus
              ? 'Circle Summary access is disabled for archived leaders.'
              : 'Circle Summary access is disabled for this leader.'
        }
        onGenerateCircleSummaryLink={async () => {
          const data = await requestCircleSummaryMagicLink();
          if (!data?.url) throw new Error('Could not generate Circle Summary link.');
          return data.url;
        }}
      />

      {/* CCB Event Explorer Modal (re-used from Calendar page) */}
      <EventExplorerModal
        isOpen={showEventExplorerModal}
        onClose={() => {
          setShowEventExplorerModal(false);
          setAttendanceRefreshKey((k) => k + 1);
        }}
        initialDate={getLocalISODate()}
        initialGroupName={leader?.ccb_group_name || leader?.circle_name || leader?.name || ''}
        ccbProfileLink={leader?.ccb_profile_link || null}
        meetingDay={leader?.day || null}
        rosterCount={rosterCount}
        leaderId={leader?.id ?? null}
        leaderName={leader?.name || null}
        leaderPhone={leader?.phone || null}
        additionalLeaderPhone={leader?.additional_leader_phone || null}
      />

      {/* Delete Circle Leader Confirmation Modal */}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDeleteLeader}
        title="Delete Circle Leader"
        message={`Are you sure you want to delete ${leader?.name || 'this circle leader'}? This action cannot be undone and will also delete all associated notes.`}
        confirmText={isDeletingLeader ? 'Deleting...' : 'Delete'}
        cancelText="Cancel"
        type="danger"
        isLoading={isDeletingLeader}
      />

      {/* Re-sync confirmation — shows what CCB would change before writing */}
      {resyncPreview && (
        <ResyncPreviewModal
          changes={resyncPreview.changes}
          selected={resyncSelected}
          isApplying={isResyncing}
          onToggle={(field) =>
            setResyncSelected((prev) => {
              const next = new Set(prev);
              if (next.has(field)) next.delete(field);
              else next.add(field);
              return next;
            })
          }
          onCancel={() => setResyncPreview(null)}
          onApply={applyResync}
        />
      )}

      {/* Follow-Up Date Picker Modal */}
      {showFollowUpDateModal && (
        <FollowUpDateModal
          leader={leader}
          followUpDateValue={followUpDateValue}
          setFollowUpDateValue={setFollowUpDateValue}
          followUpTimeValue={followUpTimeValue}
          setFollowUpTimeValue={setFollowUpTimeValue}
          followUpNoteValue={followUpNoteValue}
          setFollowUpNoteValue={setFollowUpNoteValue}
          isUpdatingFollowUp={isUpdatingFollowUp}
          setShowFollowUpDateModal={setShowFollowUpDateModal}
          handleFollowUpSave={handleFollowUpSave}
          handleFollowUpDetailsChange={handleFollowUpDetailsChange}
        />
      )}

      {/* Clear Follow-Up Confirmation Modal */}
      <ConfirmModal
        isOpen={showClearFollowUpConfirm}
        onClose={() => setShowClearFollowUpConfirm(false)}
        onConfirm={handleClearFollowUp}
        title="Clear Follow-Up"
        message={`Would you like to turn off the follow-up for ${leader?.name || 'this leader'}? This will clear the follow-up date and mark any linked todo as complete.`}
        confirmText={isUpdatingFollowUp ? 'Clearing...' : 'Turn Off'}
        cancelText="Keep Active"
        type="warning"
        isLoading={isUpdatingFollowUp}
      />

      {/* Add to Board Modal — shown after follow-up is saved */}
      {leader && (
        <AddToBoardModal
          isOpen={showAddToBoardModal}
          onClose={() => setShowAddToBoardModal(false)}
          leaderId={leaderId}
          leaderName={leader.name}
          followUpDate={savedFollowUpDate}
          followUpTime={savedFollowUpTime}
        />
      )}
    </ProtectedRoute>
  );
}
