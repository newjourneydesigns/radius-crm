'use client';

import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";
import { Bug, Lightbulb } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { isCoachingAutomationsEnabled } from "../../lib/circle-leader-toolkit/coaching/feature-flag";
import { isTeamsToolkitEnabled } from "../../lib/teams-toolkit/feature-flag";
import { isStudentToolkitEnabled } from "../../lib/student-toolkit/feature-flag";
import { MESSAGES_ENABLED } from "../../lib/features";
import GlobalSearch from './GlobalSearch';
import { useQuickActions } from "../../contexts/QuickActionsContext";

// ----- Icon components (heroicons-style, 20 × 20) -----
const TrendUpIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
  </svg>
);
const PersonLookupNavIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);
const ChartIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
  </svg>
);
const CalendarIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);
const CompassIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
  </svg>
);
const UserPlusIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
  </svg>
);
const UserIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);
const UsersIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);
const CogIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);
const QuestionIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);
const LogoutIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
  </svg>
);
const UpdateLogIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const BugReportIcon = () => (
  <Bug className="w-4 h-4" strokeWidth={1.8} />
);

const IdeaIcon = () => (
  <Lightbulb className="w-4 h-4" strokeWidth={1.8} />
);

const BirthdayCakeIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v-2m0 0V4m0 2h.01M21 16.05V19a2 2 0 01-2 2H5a2 2 0 01-2-2v-2.95M21 16.05c-1.5.5-3 .75-4.5.45-1.5-.3-3-.3-4.5 0s-3 .3-4.5-.45M21 16.05V13a2 2 0 00-2-2H5a2 2 0 00-2 2v3.05" />
  </svg>
);

const PrayerIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
  </svg>
);

const SearchNavIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
  </svg>
);

const BoardIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <rect x="3" y="3" width="7" height="9" rx="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="14" y="3" width="7" height="5" rx="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="14" y="12" width="7" height="9" rx="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="3" y="16" width="7" height="5" rx="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const NotebookIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
  </svg>
);

const MessageBulkIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
  </svg>
);

const ChatBubbleIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 10.5h8M8 14h5m-9 6l1.8-1.8A2 2 0 016.2 18H18a3 3 0 003-3V7a3 3 0 00-3-3H6a3 3 0 00-3 3v13z" />
  </svg>
);

const BellIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
  </svg>
);

const ImportCirclesIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.338-2.32 3.75 3.75 0 013.572 5.345A4.501 4.501 0 0118 19.5H6.75z" />
  </svg>
);

const MassUpdateIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
  </svg>
);

const LayoutListIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6h.008v.008H3.75V6zM3.75 12h.008v.008H3.75V12zm0 6h.008v.008H3.75V18zM8.25 6h12M8.25 12h12m-12 6h12" />
  </svg>
);

const ToolsIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
  </svg>
);

const ChevronDownIcon = () => (
  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
  </svg>
);

// ----- Nav definitions -----
const TodayIcon = () => (
  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const primaryNavItems: Array<{
  name: string;
  href: string;
  icon: React.ComponentType;
  collapseBelow?: 'lg' | 'xl';
}> = [
  { name: 'Today',         href: '/today',                 icon: TodayIcon },
  { name: 'Events',        href: '/event-summary-tracker', icon: CalendarIcon },
  { name: 'Circles',       href: '/search',                icon: SearchNavIcon },
  { name: 'Connections',   href: '/touchpoint-tracker',    icon: UsersIcon },
  { name: 'Reporting',     href: '/circle-reporting',      icon: ChartIcon,           collapseBelow: 'xl' },
  { name: 'Prayer',        href: '/prayer',                icon: PrayerIcon,          collapseBelow: 'lg' },
  { name: 'Directory',     href: '/person-lookup',         icon: PersonLookupNavIcon, collapseBelow: 'xl' },
  { name: 'Boards',        href: '/boards',                icon: BoardIcon },
  { name: 'Notebook',      href: '/notebook',              icon: NotebookIcon,        collapseBelow: 'lg' },
];

const toolsNavItems = [
  // { href: '/progress',      label: 'Progress',     Icon: TrendUpIcon }, // hidden — not ready for ACPDs
  { href: '/campaigns',    label: 'Campaigns',    Icon: LayoutListIcon,  adminOnly: true },
  { href: '/potential-leaders', label: 'Potential Leaders', Icon: UsersIcon, adminOnly: true },
  { href: '/bulk-message',  label: 'Bulk Message', Icon: MessageBulkIcon, adminOnly: true },
  { href: '/ccb-explorer',  label: 'CCB Explorer', Icon: CompassIcon,     adminOnly: true },
  { href: '/birthday-list', label: 'Birthday',     Icon: BirthdayCakeIcon },
];

const circleSummaryNavItems = [
  { href: '/admin/message-center', label: 'Message Center', Icon: MessageBulkIcon, adminOnly: true },
  { href: '/leader-messages', label: 'Leader Messages', Icon: MessageBulkIcon },
  { href: '/admin/circle-leader-resources', label: 'Leader Resources', Icon: NotebookIcon, adminOnly: true },
  { href: '/admin/leader-pro-tips', label: 'Pro Tips', Icon: IdeaIcon, adminOnly: true },
  { href: '/admin/dynamic-questions', label: 'Circle Summary Questions', Icon: LayoutListIcon, adminOnly: true },
  // { href: '/admin/leadership-snapshots/questions', label: 'Health Questions', Icon: LayoutListIcon, adminOnly: true }, // hidden — not ready for ACPDs
  // { href: '/admin/leadership-snapshots', label: 'Health Snaphots', Icon: ChartIcon, adminOnly: true }, // hidden — not ready for ACPDs
];

const teamsToolkitNavItems = [
  { href: '/admin/team-message-center', label: 'Message Center', Icon: MessageBulkIcon, adminOnly: true },
  { href: '/team-leader-messages', label: 'Leader Messages', Icon: MessageBulkIcon },
  { href: '/admin/team-leader-resources', label: 'Leader Resources', Icon: NotebookIcon, adminOnly: true },
];

// Routes here must match STUDENT_RADIUS_ROUTES in proxy.ts — that list is
// what hides them while the Student Toolkit flag is off. (/import-students is
// the sixth; it sits under Admin with the other import screens.)
const studentToolkitNavItems = [
  { href: '/admin/student-message-center', label: 'Message Center', Icon: MessageBulkIcon, adminOnly: true },
  { href: '/student-leader-messages', label: 'Leader Messages', Icon: MessageBulkIcon },
  { href: '/admin/student-leader-resources', label: 'Leader Resources', Icon: NotebookIcon, adminOnly: true },
  { href: '/admin/student-groups', label: 'Student Groups', Icon: LayoutListIcon, adminOnly: true },
  { href: '/admin/student-leaders', label: 'Student Leaders', Icon: UsersIcon, adminOnly: true },
];

const adminToolsNavItems = [
  // Hidden until the coaching automations feature flag is turned on.
  ...(isCoachingAutomationsEnabled()
    ? [{ href: '/admin/coaching-automations', label: 'Coaching Automations', Icon: IdeaIcon }]
    : []),
  { href: '/import-circles',         label: 'Import Circles',           Icon: ImportCirclesIcon },
  { href: '/leaders/new', label: 'Add a Leader',         Icon: UserPlusIcon },
  // Hidden until the Teams Toolkit feature flag is turned on.
  ...(isTeamsToolkitEnabled()
    ? [{ href: '/import-team',        label: 'Import Host Team',         Icon: UserPlusIcon }]
    : []),
  // Hidden until the Student Toolkit feature flag is turned on.
  ...(isStudentToolkitEnabled()
    ? [{ href: '/import-students',    label: 'Import Students',          Icon: UserPlusIcon }]
    : []),
  { href: '/import-circles/#mass-update', label: 'Mass Update',         Icon: MassUpdateIcon },
  { href: '/users',                  label: 'Manage Users',             Icon: UsersIcon },
  { href: '/ccb-usage',              label: 'CCB Usage',                Icon: ChartIcon },
  { href: '/admin/ccb-event-occurrence-delete', label: 'CCB Event Management', Icon: CalendarIcon },
];

const feedbackNavItems = [
  { href: '/f/i-have-an-idea-yyjiwi', label: 'Share Your Idea', Icon: IdeaIcon },
  { href: 'https://vccradius.netlify.app/f/circles-toolkit-bug-report-copy-7o4vfp', label: 'Report A Bug', Icon: BugReportIcon },
];

interface AuthenticatedNavigationProps {
  openAlertCount: number;
  acpdUnreadCount: number;
  inboxUnreadCount: number;
  showUpdateLogBadge: boolean;
}

export default function AuthenticatedNavigation({
  openAlertCount,
  acpdUnreadCount,
  inboxUnreadCount,
  showUpdateLogBadge,
}: AuthenticatedNavigationProps) {
  const { user, signOut, isAuthenticated, isAdmin } = useAuth();
  const { open: openQuickAction } = useQuickActions();
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname() ?? '';

  const closeAll = useCallback(() => {
    setToolsMenuOpen(false);
    setUserMenuOpen(false);
  }, []);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(target)) setToolsMenuOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(target)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close menus on route change
  useEffect(() => { closeAll(); }, [pathname, closeAll]);

  if (!isAuthenticated()) return null;

  const admin = isAdmin();
  const visibleToolsNavItems = toolsNavItems.filter((item) => !item.adminOnly || admin);
  const visibleCircleSummaryNavItems = circleSummaryNavItems.filter((item) => !item.adminOnly || admin);
  const visibleTeamsToolkitNavItems = teamsToolkitNavItems.filter((item) => !item.adminOnly || admin);
  const visibleStudentToolkitNavItems = studentToolkitNavItems.filter((item) => !item.adminOnly || admin);
  const initials = user?.name
    ? user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.email?.[0].toUpperCase() ?? '?';

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  const dropdownLinkClass = (href: string) => {
    const activeHref = href.split(/[?#]/)[0];
    return `flex items-center gap-2.5 px-4 py-2 text-sm transition-colors ${
      isActive(activeHref)
        ? 'text-vc-300 bg-vc-500/10 border-l-2 border-vc-500/60'
        : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
    }`;
  };

  return (
    <nav className="nav-premium hidden md:block bg-[#1a1c22]/97 backdrop-blur-md border-b border-white/[0.06] relative z-[10000]">
      <div className="w-full px-4 sm:px-6">
        <div className="flex items-center h-14">

          {/* ── Brand — flush left ── */}
          <Link href="/event-summary-tracker" className="flex items-center space-x-2 shrink-0 group">
            <Image src="/icon-32x32.png" alt="Radius" width={28} height={28} className="rounded-lg group-hover:scale-105 transition-transform" />
            <span className="text-base font-bold text-white tracking-tight">Radius</span>
          </Link>

          {/* ── Primary nav — immediately after brand, collapses at narrower widths ── */}
          <div className="flex items-center gap-0.5 ml-3">
            {primaryNavItems.map(({ name, href, icon: Icon, collapseBelow }) => (
              <Link
                key={href}
                href={href}
                className={`${
                  collapseBelow === 'lg' ? 'hidden lg:flex' :
                  collapseBelow === 'xl' ? 'hidden xl:flex' :
                  'flex'
                } items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 ${
                  isActive(href)
                    ? 'nav-active-pill'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon />
                {name}
                {href === '/today' && openAlertCount > 0 && (
                  <span
                    role="img"
                    aria-label={`${openAlertCount} open item${openAlertCount === 1 ? '' : 's'} today`}
                    className="w-[7px] h-[7px] rounded-full bg-red-500 shrink-0"
                  />
                )}
              </Link>
            ))}
          </div>

          {/* ── Spacer ── */}
          <div className="flex-1 min-w-0" />

          {/* ── Right: Search + Tools + User — flush right ── */}
          <div className="flex items-center gap-1 shrink-0">
            <GlobalSearch />

            {/* Quick add card — natural-language quick capture */}
            <button
              onClick={() => openQuickAction('card')}
              aria-label="Quick add card"
              title="Quick add card"
              className="flex items-center justify-center w-9 h-9 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors duration-150"
            >
              <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
            </button>

            {/* Inbox (all users) */}
            <Link
              href="/inbox"
              aria-label={inboxUnreadCount > 0 ? `Inbox, ${inboxUnreadCount} unread` : 'Inbox'}
              className={`relative flex items-center justify-center w-9 h-9 rounded-lg transition-colors duration-150 ${
                isActive('/inbox')
                  ? 'bg-white/[0.14] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <BellIcon />
              {inboxUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white ring-2 ring-[#1a1c22]">
                  {inboxUnreadCount > 9 ? '9+' : inboxUnreadCount}
                </span>
              )}
            </Link>

            {/* Team messaging (ACPD only) — hidden behind a feature flag for now */}
            {MESSAGES_ENABLED && admin && (
              <Link
                href="/messages"
                aria-label={acpdUnreadCount > 0 ? `Messages, ${acpdUnreadCount} unread` : 'Messages'}
                className={`relative flex items-center justify-center w-9 h-9 rounded-lg transition-colors duration-150 ${
                  isActive('/messages')
                    ? 'bg-white/[0.14] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <ChatBubbleIcon />
                {acpdUnreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white ring-2 ring-[#1a1c22]">
                    {acpdUnreadCount > 9 ? '9+' : acpdUnreadCount}
                  </span>
                )}
              </Link>
            )}

            {/* Tools dropdown */}
            <div className="relative" ref={toolsMenuRef}>
              <button
                onClick={() => { setToolsMenuOpen(v => !v); setUserMenuOpen(false); }}
                aria-expanded={toolsMenuOpen}
                aria-haspopup="true"
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border border-white/10 transition-colors duration-150 focus:outline-none ${
                  toolsMenuOpen ? 'bg-white/[0.14] text-white' : 'bg-white/[0.06] text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <ToolsIcon />
                <span>Tools</span>
                <ChevronDownIcon />
              </button>

              {toolsMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#1a1c22] border border-white/[0.08] shadow-2xl shadow-black/50 ring-1 ring-black/20 z-[99999] overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                  {/* Collapsed nav items — visible only when screen is too narrow to show them in the bar */}
                  <div className="xl:hidden">
                    <div className="px-3 py-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Navigate</p>
                    </div>
                    <div className="py-1">
                      {primaryNavItems.filter(i => i.collapseBelow).map(({ name, href, icon: Icon, collapseBelow }) => (
                        <Link
                          key={href}
                          href={href}
                          onClick={closeAll}
                          className={`${dropdownLinkClass(href)}${collapseBelow === 'lg' ? ' lg:hidden' : ''}`}
                        >
                          <Icon />
                          {name}
                          {href === '/today' && openAlertCount > 0 && (
                            <span className="w-[7px] h-[7px] rounded-full bg-red-500 shrink-0 ml-auto" />
                          )}
                        </Link>
                      ))}
                    </div>
                    <div className="border-t border-white/[0.06]" />
                  </div>
                  <div className="px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Tools</p>
                  </div>
                  <div className="py-1">
                    {visibleToolsNavItems.map(({ href, label, Icon }) => (
                      <Link key={href} href={href} onClick={closeAll} className={dropdownLinkClass(href)}>
                        <Icon /> {label}
                      </Link>
                    ))}
                  </div>
                  <div className="border-t border-white/[0.06] px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Circles Toolkit</p>
                  </div>
                  <div className="py-1">
                    {visibleCircleSummaryNavItems.map(({ href, label, Icon }) => (
                      <Link key={href} href={href} onClick={closeAll} className={dropdownLinkClass(href)}>
                        <Icon /> {label}
                      </Link>
                    ))}
                  </div>
                  {isTeamsToolkitEnabled() && (
                    <>
                      <div className="border-t border-white/[0.06] px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Teams Toolkit</p>
                      </div>
                      <div className="py-1">
                        {visibleTeamsToolkitNavItems.map(({ href, label, Icon }) => (
                          <Link key={href} href={href} onClick={closeAll} className={dropdownLinkClass(href)}>
                            <Icon /> {label}
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                  {isStudentToolkitEnabled() && (
                    <>
                      <div className="border-t border-white/[0.06] px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Student Toolkit</p>
                      </div>
                      <div className="py-1">
                        {visibleStudentToolkitNavItems.map(({ href, label, Icon }) => (
                          <Link key={href} href={href} onClick={closeAll} className={dropdownLinkClass(href)}>
                            <Icon /> {label}
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                  {admin && (
                    <>
                      <div className="border-t border-white/[0.06] px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Admin</p>
                      </div>
                      <div className="py-1">
                        {adminToolsNavItems.map(({ href, label, Icon }) => (
                          <Link key={href} href={href} onClick={closeAll} className={dropdownLinkClass(href)}>
                            <Icon /> {label}
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="border-t border-white/[0.06] px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Feedback</p>
                  </div>
                  <div className="py-1">
                    {feedbackNavItems.map(({ href, label, Icon }) => (
                      <Link key={href} href={href} onClick={closeAll} className={dropdownLinkClass(href)}>
                        <Icon /> {label}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User avatar dropdown */}
            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => { setUserMenuOpen(v => !v); setToolsMenuOpen(false); }}
                aria-expanded={userMenuOpen}
                aria-haspopup="true"
                className={`flex items-center justify-center w-8 h-8 rounded-full bg-vc-fab text-[12px] font-semibold text-white transition-all duration-150 focus:outline-none ${
                  userMenuOpen ? 'ring-2 ring-vc-400/50' : 'hover:opacity-90'
                }`}
                title={user?.name || user?.email || 'Account'}
              >
                {initials}
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-[#1a1c22] border border-white/[0.08] shadow-2xl shadow-black/50 ring-1 ring-black/20 z-[99999] overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                  {/* User info header */}
                  <div className="px-4 py-3 border-b border-white/[0.06]">
                    <p className="text-sm font-semibold text-white truncate">{user?.name}</p>
                    <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                    {admin && (
                      <span className="mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-500/15 text-slate-400 ring-1 ring-zinc-500/20">
                        Admin
                      </span>
                    )}
                  </div>

                  {/* Account links */}
                  <div className="py-1">
                    <Link href="/profile"  onClick={closeAll} className={dropdownLinkClass('/profile')}>
                      <UserIcon /> Profile
                    </Link>
                    <Link href="/get-started" onClick={closeAll} className={dropdownLinkClass('/get-started')}>
                      <CompassIcon /> Get Started
                    </Link>
                    <Link href="/settings" onClick={closeAll} className={dropdownLinkClass('/settings')}>
                      <CogIcon /> Settings
                    </Link>
                    <Link href="/help"       onClick={closeAll} className={dropdownLinkClass('/help')}>
                      <QuestionIcon /> Help
                    </Link>
                    <Link href="/blog"       onClick={closeAll} className={dropdownLinkClass('/blog')}>
                      <NotebookIcon /> Radius Blog
                    </Link>
                    <Link href="/update-log" onClick={closeAll} className={dropdownLinkClass('/update-log')}>
                      <UpdateLogIcon />
                      <span className="flex items-center gap-2">
                        Update Log
                        {showUpdateLogBadge && (
                          <span className="inline-flex items-center rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-400/30">
                            New
                          </span>
                        )}
                      </span>
                    </Link>
                  </div>

                  {/* Sign out */}
                  <div className="border-t border-white/[0.06] py-1">
                    <button
                      onClick={() => { signOut(); closeAll(); }}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                    >
                      <LogoutIcon />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </nav>
  );
}
