'use client';

import type { Dispatch, SetStateAction } from 'react';
import type { CircleLeader } from '../../lib/supabase';
import { formatFrequencyLabel } from '../../lib/frequencyUtils';
import { CIRCLE_LOCATION_OPTIONS } from '../../lib/leaderFieldValues';
import {
  convertAMPMTo24Hour,
  formatMeetingTimeToAMPM,
  normalizeCircleTypeValue,
} from '../../lib/circleProfileHelpers';

type Option = { id: number; value: string };
type Director = { id: number; name: string };

/** Circle Info (or Team Info for host teams) card, view + edit modes. */
export default function CircleInfoSection({
  leader,
  editedLeader,
  isEditing,
  isHostTeam,
  leaderError,
  statuses,
  circleTypes,
  frequencies,
  campuses,
  directors,
  hostTeamDirectors,
  ccbEventIdsInput,
  setCcbEventIdsInput,
  handleLeaderFieldChange,
}: {
  leader: CircleLeader;
  editedLeader: Partial<CircleLeader>;
  isEditing: boolean;
  isHostTeam: boolean;
  leaderError: string;
  statuses: Option[];
  circleTypes: Option[];
  frequencies: Option[];
  campuses: Option[];
  directors: Director[];
  hostTeamDirectors: Director[];
  ccbEventIdsInput: string;
  setCcbEventIdsInput: Dispatch<SetStateAction<string>>;
  handleLeaderFieldChange: (field: keyof CircleLeader, value: string | boolean) => void;
}) {
  return (
    <div className="order-4 lg:order-3 lg:flex-1 bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass">
      <div className="px-6 py-4 border-b border-zinc-700">
        <h2 className="text-base font-semibold text-white">{isHostTeam ? 'Team Info' : 'Circle Info'}</h2>
      </div>
      <div className="p-6">
        {leaderError && (
          <div className="mb-4 flex items-center text-sm text-red-600 dark:text-red-400">
            <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            {leaderError}
          </div>
        )}
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Circle Name (circle) / Team Name (host team) - full width */}
          <div className="sm:col-span-2">
            <dt className="text-sm font-medium text-slate-400">{isHostTeam ? 'Team Name' : 'Circle Name'}</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="text"
                  value={isHostTeam
                    ? (editedLeader.team_name !== undefined ? editedLeader.team_name : (leader.team_name || ''))
                    : (editedLeader.circle_name !== undefined ? editedLeader.circle_name : (leader.circle_name || leader.name || ''))}
                  onChange={(e) => handleLeaderFieldChange(isHostTeam ? 'team_name' : 'circle_name', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                  placeholder={isHostTeam ? 'e.g. Fire Mound Usher Team' : 'e.g. FMT | S3 | Casey and Ashley Bates'}
                />
              ) : (
                <span className="text-sm text-slate-200">
                  {isHostTeam ? (leader.team_name || 'Not provided') : (leader.circle_name || leader.name || 'Not provided')}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-slate-400">Status</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={editedLeader.status || 'active'}
                  onChange={(e) => handleLeaderFieldChange('status', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  {statuses.map((status) => (
                    <option key={status.id} value={status.value}>
                      {status.value.charAt(0).toUpperCase() + status.value.slice(1)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-slate-200">
                  {leader.status === 'off-boarding'
                    ? 'Off-boarding'
                    : leader.status
                      ? leader.status.charAt(0).toUpperCase() + leader.status.slice(1)
                      : 'Unknown'}
                </span>
              )}
            </dd>
          </div>
          {!isHostTeam && <div>
            <dt className="text-sm font-medium text-slate-400">Circle Type</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={editedLeader.circle_type || ''}
                  onChange={(e) => handleLeaderFieldChange('circle_type', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  <option value="">Select Circle Type</option>
                  {circleTypes.map((type) => (
                    <option key={type.id} value={type.value}>
                      {type.value}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-slate-200">{normalizeCircleTypeValue(leader.circle_type) || 'Not specified'}</span>
              )}
            </dd>
          </div>}
          {/* CCB's "Circle Location" classification — where the circle
              meets (campus / city / online), not the street address. */}
          {!isHostTeam && <div>
            <dt className="text-sm font-medium text-slate-400">Circle Location</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={editedLeader.circle_location || ''}
                  onChange={(e) => handleLeaderFieldChange('circle_location', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  <option value="">Select Circle Location</option>
                  {CIRCLE_LOCATION_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-slate-200">{leader.circle_location || 'Not specified'}</span>
              )}
            </dd>
          </div>}
          {!isHostTeam && <div>
            <dt className="text-sm font-medium text-slate-400">Meeting Day</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={editedLeader.day || ''}
                  onChange={(e) => handleLeaderFieldChange('day', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  <option value="">Select Day</option>
                  <option value="Monday">Monday</option>
                  <option value="Tuesday">Tuesday</option>
                  <option value="Wednesday">Wednesday</option>
                  <option value="Thursday">Thursday</option>
                  <option value="Friday">Friday</option>
                  <option value="Saturday">Saturday</option>
                  <option value="Sunday">Sunday</option>
                </select>
              ) : (
                <span className="text-sm text-slate-200">{leader.day || 'Not specified'}</span>
              )}
            </dd>
          </div>}
          {!isHostTeam && <div>
            <dt className="text-sm font-medium text-slate-400">Meeting Time</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="time"
                  value={leader.time?.includes('AM') || leader.time?.includes('PM')
                    ? convertAMPMTo24Hour(leader.time)
                    : editedLeader.time || ''}
                  onChange={(e) => handleLeaderFieldChange('time', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                />
              ) : (
                <span className="text-sm text-slate-200">{formatMeetingTimeToAMPM(leader.time || '') || 'Not specified'}</span>
              )}
            </dd>
          </div>}
          {!isHostTeam && <div>
            <dt className="text-sm font-medium text-slate-400">Meeting Frequency</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={editedLeader.frequency || ''}
                  onChange={(e) => handleLeaderFieldChange('frequency', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  <option value="">Select Frequency</option>
                  {frequencies.map((frequency) => (
                    <option key={frequency.id} value={frequency.value}>
                      {formatFrequencyLabel(frequency.value)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-slate-200">{leader.frequency || 'Not specified'}</span>
              )}
            </dd>
          </div>}
          {!isHostTeam && /(bi-?week|every other)/i.test((isEditing ? editedLeader.frequency : leader.frequency) || '') && (
          <div>
            <dt className="text-sm font-medium text-slate-400">Bi-weekly Start Date</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="date"
                  value={editedLeader.meeting_start_date !== undefined ? (editedLeader.meeting_start_date || '') : (leader.meeting_start_date || '')}
                  onChange={(e) => handleLeaderFieldChange('meeting_start_date', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                />
              ) : (
                <span className="text-sm text-slate-200">{leader.meeting_start_date || 'Not set'}</span>
              )}
            </dd>
          </div>
          )}
          <div>
            <dt className="text-sm font-medium text-slate-400">Director</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={isHostTeam ? (editedLeader.director || '') : (editedLeader.acpd || '')}
                  onChange={(e) => handleLeaderFieldChange(isHostTeam ? 'director' : 'acpd', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  <option value="">Select Director</option>
                  {(isHostTeam ? hostTeamDirectors : directors).map((d) => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-slate-200">
                  {isHostTeam ? (leader.director || 'Not assigned') : (leader.acpd || 'Not assigned')}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-slate-400">Campus</dt>
            <dd className="mt-1">
              {isEditing ? (
                <select
                  value={editedLeader.campus || ''}
                  onChange={(e) => handleLeaderFieldChange('campus', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                >
                  <option value="">Select Campus</option>
                  {campuses.map((campus) => (
                    <option key={campus.id} value={campus.value}>
                      {campus.value}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-slate-200">{leader.campus || 'Not specified'}</span>
              )}
            </dd>
          </div>
          {!isHostTeam && <div className="sm:col-span-2">
            <dt className="text-sm font-medium text-slate-400">Location</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="text"
                  value={editedLeader.location !== undefined ? editedLeader.location : (leader.location || '')}
                  onChange={(e) => handleLeaderFieldChange('location', e.target.value)}
                  placeholder="e.g. Flower Mound — Smith home"
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                />
              ) : (
                <span className="text-sm text-slate-200">{leader.location || 'Not specified'}</span>
              )}
            </dd>
          </div>}
          {!isHostTeam && <div>
            <dt className="text-sm font-medium text-slate-400">CCB Group ID</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="text"
                  value={editedLeader.ccb_group_id !== undefined ? editedLeader.ccb_group_id : (leader.ccb_group_id || '')}
                  onChange={(e) => handleLeaderFieldChange('ccb_group_id', e.target.value)}
                  placeholder="e.g. 201"
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                />
              ) : (
                <span className="text-sm text-slate-200">{leader.ccb_group_id || 'Not set'}</span>
              )}
            </dd>
          </div>}
          {!isHostTeam && isEditing && <div>
            <dt className="text-sm font-medium text-slate-400">
              CCB Event IDs
              <span className="ml-1.5 text-xs font-normal text-slate-500">(optional)</span>
            </dt>
            <dd className="mt-1">
              <input
                type="text"
                value={ccbEventIdsInput}
                onChange={(e) => setCcbEventIdsInput(e.target.value)}
                placeholder="e.g. 8757, 8801"
                className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                CCB event IDs backing this circle&apos;s attendance. Usually filled automatically by &ldquo;Re-sync from CCB&rdquo;; override only if needed.
              </p>
            </dd>
          </div>}
          {!isHostTeam && (isEditing || leader.ccb_group_name) && <div>
            <dt className="text-sm font-medium text-slate-400">
              CCB Group Name Override
              {isEditing && <span className="ml-1.5 text-xs font-normal text-slate-500">(optional)</span>}
            </dt>
            <dd className="mt-1">
              {isEditing ? (
                <>
                  <input
                    type="text"
                    value={editedLeader.ccb_group_name !== undefined ? editedLeader.ccb_group_name : (leader.ccb_group_name || '')}
                    onChange={(e) => handleLeaderFieldChange('ccb_group_name', e.target.value)}
                    placeholder="e.g. LVT | S1 | Todd Baden"
                    className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    Radius normally finds this circle&apos;s attendance and calendar in CCB using the leader&apos;s name. If the group is saved under a different name in CCB, type that exact name here so the data lines up. Leave blank to use the leader&apos;s name.
                  </p>
                </>
              ) : (
                <span className="text-sm text-slate-200">{leader.ccb_group_name}</span>
              )}
            </dd>
          </div>}
          {/* Link is derived from the Group ID, so it's view-only (hidden while editing). */}
          {!isHostTeam && !isEditing && <div className="sm:col-span-2">
            <dt className="text-sm font-medium text-slate-400">CCB Circle Link</dt>
            <dd className="mt-1">
              {(
                <span className="text-sm text-slate-200">
                  {leader.ccb_group_id ? (
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`https://valleycreekchurch.ccbchurch.com/goto/groups/${leader.ccb_group_id}/events`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center px-3 py-2 bg-gray-100/80 dark:bg-gray-700/60 text-gray-700 dark:text-gray-300 hover:bg-gray-200/80 dark:hover:bg-gray-600/60 rounded-xl transition-all duration-200 text-sm font-medium hover:scale-[1.02] active:scale-[0.98] backdrop-blur-sm"
                      >
                        <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        View CCB Calendar
                      </a>
                      <a
                        href={`https://valleycreekchurch.ccbchurch.com/group_edit.php?ax=edit&group_id=${leader.ccb_group_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center px-3 py-2 bg-gray-100/80 dark:bg-gray-700/60 text-gray-700 dark:text-gray-300 hover:bg-gray-200/80 dark:hover:bg-gray-600/60 rounded-xl transition-all duration-200 text-sm font-medium hover:scale-[1.02] active:scale-[0.98] backdrop-blur-sm"
                      >
                        <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                        Edit Group in CCB
                      </a>
                    </div>
                  ) : leader.ccb_profile_link ? (
                    <a
                      href={leader.ccb_profile_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-2 bg-gray-100/80 dark:bg-gray-700/60 text-gray-700 dark:text-gray-300 hover:bg-gray-200/80 dark:hover:bg-gray-600/60 rounded-xl transition-all duration-200 text-sm font-medium hover:scale-[1.02] active:scale-[0.98] backdrop-blur-sm"
                    >
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      View CCB Circle
                    </a>
                  ) : (
                    'Not specified'
                  )}
                </span>
              )}
            </dd>
          </div>}
        </dl>
      </div>
    </div>
  );
}
