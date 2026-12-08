import { buildTimeOptions15Min } from './timeUtils';
import type { LeadershipSnapshot } from './supabase';

// Shared helpers for the Circle Leader profile page (app/circle/[id]/page.tsx)
// and its section components in components/circle/.

export const CCB_BASE_URL = 'https://valleycreekchurch.ccbchurch.com';

// Helper function to format time to AM/PM
export const formatTimeToAMPM = (time: string | undefined | null): string => {
  if (!time) return 'Not scheduled';
  
  // If already in AM/PM format, return as is
  if (time.includes('AM') || time.includes('PM')) {
    return time;
  }
  
  // Convert 24-hour format to 12-hour format
  const [hours, minutes] = time.split(':');
  const hour24 = parseInt(hours);
  
  if (hour24 === 0) {
    return `12:${minutes} AM`;
  } else if (hour24 < 12) {
    return `${hour24}:${minutes} AM`;
  } else if (hour24 === 12) {
    return `12:${minutes} PM`;
  } else {
    return `${hour24 - 12}:${minutes} PM`;
  }
};

// Helper function to convert AM/PM time to 24-hour format for HTML time input
export const convertAMPMTo24Hour = (time: string | undefined | null): string => {
  if (!time) return '';
  
  // If already in 24-hour format, return as is
  if (!time.includes('AM') && !time.includes('PM')) {
    return time;
  }
  
  const [timePart, period] = time.split(' ');
  const [hours, minutes] = timePart.split(':');
  let hour24 = parseInt(hours);
  
  if (period === 'AM' && hour24 === 12) {
    hour24 = 0;
  } else if (period === 'PM' && hour24 !== 12) {
    hour24 += 12;
  }
  
  return `${hour24.toString().padStart(2, '0')}:${minutes}`;
};

export const TIME_OPTIONS_15_MIN = buildTimeOptions15Min('08:00');

// Helper function to get follow-up date status
export const getFollowUpStatus = (dateString: string | undefined | null): { 
  isOverdue: boolean; 
  isApproaching: boolean; 
  daysUntil: number;
} => {
  if (!dateString) return { isOverdue: false, isApproaching: false, daysUntil: 0 };
  
  try {
    // Parse the date as local date to avoid timezone issues
    const [year, month, day] = dateString.split('-').map(Number);
    const followUpDate = new Date(year, month - 1, day); // month is 0-indexed
    const today = new Date();
    
    // Reset time to compare just dates
    followUpDate.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    
    const diffTime = followUpDate.getTime() - today.getTime();
    const daysUntil = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    return {
      isOverdue: daysUntil < 0,
      isApproaching: daysUntil >= 0 && daysUntil <= 3, // Approaching if within 3 days
      daysUntil
    };
  } catch (error) {
    return { isOverdue: false, isApproaching: false, daysUntil: 0 };
  }
};

export const getLocalISODate = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Helper function to format date for display (avoiding timezone issues)
export const formatDateForDisplay = (dateString: string | undefined | null): string => {
  if (!dateString) return 'Not set';
  
  try {
    // Parse the date as local date to avoid timezone issues
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(year, month - 1, day); // month is 0-indexed
    
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long', 
      day: 'numeric'
    });
  } catch (error) {
    return dateString; // Fallback to raw string
  }
};

// Helper function to convert AM/PM time to 24-hour format for input
export const convertToMilitaryTime = (time: string | undefined | null): string => {
  if (!time) return '';
  
  // If already in 24-hour format, return as is
  if (!time.includes('AM') && !time.includes('PM')) {
    return time;
  }
  
  const [timePart, period] = time.split(' ');
  const [hours, minutes] = timePart.split(':');
  let hour24 = parseInt(hours);
  
  if (period === 'AM' && hour24 === 12) {
    hour24 = 0;
  } else if (period === 'PM' && hour24 !== 12) {
    hour24 += 12;
  }
  
  return `${hour24.toString().padStart(2, '0')}:${minutes}`;
};

// Helper function to format date and time for display
export const formatDateTime = (dateString: string): string => {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};


export const uniqueByValue = <T extends { value: string }>(items: T[]): T[] => {
  const map = new Map<string, T>();
  for (const item of items || []) {
    const key = (item?.value || '').trim();
    if (!key) continue;
    if (!map.has(key)) map.set(key, item);
  }
  return Array.from(map.values());
};

export const normalizeCircleTypeValue = (value: string | undefined | null): string => {
  const raw = (value || '').trim();
  if (!raw) return '';
  const m = raw.match(/^Young\s*Adult\s*\|\s*(.+)$/i);
  if (m && m[1]) return `YA | ${m[1].trim()}`;
  return raw;
};

export type CircleSummaryAccessStatus = {
  enabled: boolean;
  blockedByStatus: boolean;
  migrationRequired?: boolean;
  activeSessions: number;
  lastSeenAt: string | null;
};

export const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error ? error.message : fallback;

/** Rating scale max a snapshot was scored on (frozen, or inferred). */
export const snapMax = (snap: LeadershipSnapshot): number =>
  snap.template?.scale?.length || (snap.template_version === 1 ? 4 : 5);

// Meeting-time formatter the profile page actually renders with (it used to be
// declared inside the page component, shadowing formatTimeToAMPM above).
// Formats an HH:MM string in Central Time.
export const formatMeetingTimeToAMPM = (timeString: string) => {
  if (!timeString) return 'Not scheduled';

  try {
    // Parse the time string (expecting HH:MM format)
    const [hours, minutes] = timeString.split(':').map(Number);

    // Create a date object for today with the given time
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);

    // Format to 12-hour time with AM/PM in Central Time
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Chicago' // Central Time
    });
  } catch (error) {
    console.error('Error formatting time:', error);
    return timeString; // Fallback to original time string
  }
};
