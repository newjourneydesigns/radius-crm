'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Cake } from 'lucide-react';
import type { CircleLeader } from '../../lib/supabase';
import CCBPersonLookup from '../ui/CCBPersonLookup';
import type { CCBPerson } from '../ui/CCBPersonLookup';

type PhoneAction = { phone: string; name: string };

/** Primary Leader card: name, phone, email, birthday, CCB profile. */
export default function PrimaryLeaderSection({
  leader,
  editedLeader,
  isEditing,
  isHostTeam,
  ccbIndividualIdInput,
  setCcbIndividualIdInput,
  handleLeaderFieldChange,
  setPhoneActionModal,
  openEmailLink,
}: {
  leader: CircleLeader;
  editedLeader: Partial<CircleLeader>;
  isEditing: boolean;
  isHostTeam: boolean;
  ccbIndividualIdInput: string;
  setCcbIndividualIdInput: Dispatch<SetStateAction<string>>;
  handleLeaderFieldChange: (field: keyof CircleLeader, value: string | boolean) => void;
  setPhoneActionModal: Dispatch<SetStateAction<PhoneAction | null>>;
  openEmailLink: (email: string, name: string) => void;
}) {
  return (
    <div className="order-1 lg:order-1 bg-brand-dark border border-zinc-700 rounded-xl shadow-card-glass">
      <div className="px-6 py-4 border-b border-zinc-700">
        <h2 className="text-base font-semibold text-white">Primary Leader</h2>
      </div>
      <div className="p-6">
        {isEditing && !isHostTeam && (
          <div className="mb-4">
            <CCBPersonLookup
              size="sm"
              label="Fill from CCB"
              placeholder="Search CCB by name or phone to auto-fill..."
              onSelect={(person: CCBPerson) => {
                handleLeaderFieldChange('name', person.fullName);
                if (person.mobilePhone || person.phone) {
                  handleLeaderFieldChange('phone', person.mobilePhone || person.phone);
                }
                if (person.email) {
                  handleLeaderFieldChange('email', person.email);
                }
                if (person.profileLink) {
                  handleLeaderFieldChange('leader_ccb_profile_link', person.profileLink);
                }
              }}
            />
          </div>
        )}
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <dt className="text-sm font-medium text-slate-400">Name</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="text"
                  value={editedLeader.name || ''}
                  onChange={(e) => handleLeaderFieldChange('name', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                  placeholder="Enter primary leader name"
                />
              ) : (
                <span className="text-sm text-slate-200">{leader.name || 'Not provided'}</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-slate-400">Phone</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="tel"
                  value={editedLeader.phone || ''}
                  onChange={(e) => handleLeaderFieldChange('phone', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                  placeholder="Enter phone"
                />
              ) : leader.phone ? (
                <button
                  onClick={() => setPhoneActionModal({ phone: leader.phone!, name: leader.name })}
                  className="inline-flex items-center gap-1.5 text-sm text-vc-400 hover:text-vc-300 transition-colors"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                  {leader.phone}
                </button>
              ) : (
                <span className="text-sm text-slate-500">Not provided</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-slate-400">Email</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="email"
                  value={editedLeader.email || ''}
                  onChange={(e) => handleLeaderFieldChange('email', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                  placeholder="Enter email"
                />
              ) : leader.email ? (
                <button
                  onClick={() => openEmailLink(leader.email!, leader.name)}
                  title={leader.email}
                  className="inline-flex items-center gap-1.5 text-sm text-vc-400 hover:text-vc-300 transition-colors max-w-full min-w-0"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 4.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  <span className="truncate">{leader.email}</span>
                </button>
              ) : (
                <span className="text-sm text-slate-500">Not provided</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400"><Cake className="h-4 w-4" />Birthday</dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="date"
                  value={editedLeader.birthday !== undefined ? editedLeader.birthday : (leader.birthday || '')}
                  onChange={(e) => handleLeaderFieldChange('birthday', e.target.value)}
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                />
              ) : (
                <span className="text-sm text-slate-200">
                  {leader.birthday
                    ? new Date(leader.birthday + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
                    : 'Not set'}
                </span>
              )}
            </dd>
          </div>
          {!isHostTeam && <div className="sm:col-span-2">
            <dt className="text-sm font-medium text-slate-400">
              {isEditing ? 'CCB Individual ID' : 'CCB Profile Link'}
              {isEditing && <span className="ml-1.5 text-xs font-normal text-slate-500">(optional)</span>}
            </dt>
            <dd className="mt-1">
              {isEditing ? (
                <input
                  type="text"
                  value={ccbIndividualIdInput}
                  onChange={(e) => setCcbIndividualIdInput(e.target.value)}
                  placeholder="e.g. 10501"
                  className="w-full px-3 py-1 text-sm border border-zinc-600 rounded-md bg-zinc-700 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-vc-500 focus:border-transparent"
                />
              ) : (
                <span className="text-sm text-slate-200">
                  {leader.leader_ccb_profile_link ? (
                    <a
                      href={leader.leader_ccb_profile_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-2 bg-gray-100/80 dark:bg-gray-700/60 text-gray-700 dark:text-gray-300 hover:bg-gray-200/80 dark:hover:bg-gray-600/60 rounded-xl transition-all duration-200 text-sm font-medium hover:scale-[1.02] active:scale-[0.98] backdrop-blur-sm"
                    >
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      View Leader Profile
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
