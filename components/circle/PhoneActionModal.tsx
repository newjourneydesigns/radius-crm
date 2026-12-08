'use client';

import type { Dispatch, SetStateAction } from 'react';

type PhoneAction = { phone: string; name: string };

/** "Call or Text" sheet opened from a leader's phone number. */
export default function PhoneActionModal({
  phoneActionModal,
  setPhoneActionModal,
  callNumber,
  textNumber,
}: {
  phoneActionModal: PhoneAction;
  setPhoneActionModal: Dispatch<SetStateAction<PhoneAction | null>>;
  callNumber: (phone: string) => void;
  textNumber: (phone: string, name: string) => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[10001] flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={() => setPhoneActionModal(null)}
    >
      <div
        className="w-full sm:max-w-sm bg-brand-dark border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Contact</p>
          <p className="text-base font-semibold text-white">{phoneActionModal.name}</p>
          <p className="text-sm text-slate-400 mt-0.5">{phoneActionModal.phone}</p>
        </div>
        <div className="px-3 pb-3 space-y-2">
          <button
            onClick={() => { callNumber(phoneActionModal.phone); setPhoneActionModal(null); }}
            className="w-full flex items-center gap-3 px-4 py-3 bg-zinc-700 hover:bg-zinc-600 text-white rounded-xl transition-colors text-sm font-medium"
          >
            <svg className="w-5 h-5 text-green-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
            </svg>
            Call
          </button>
          <button
            onClick={() => { textNumber(phoneActionModal.phone, phoneActionModal.name); setPhoneActionModal(null); }}
            className="w-full flex items-center gap-3 px-4 py-3 bg-zinc-700 hover:bg-zinc-600 text-white rounded-xl transition-colors text-sm font-medium"
          >
            <svg className="w-5 h-5 text-vc-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            Text
          </button>
        </div>
        <div className="px-3 pb-4">
          <button
            onClick={() => setPhoneActionModal(null)}
            className="w-full py-2.5 text-slate-400 hover:text-white text-sm font-medium rounded-xl hover:bg-zinc-700 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
