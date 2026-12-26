import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { AddOnItem, ClientSessionItem, PackagePlan, Region } from '../../types';
import { formatRupiah } from '../../utils/formatters';
import { extraMinutes, getSessionOptions, isExtraTime, newSessionFrom } from '../../utils/sessions';
import { SessionTimePicker } from '../common/SessionTimePicker';

const MANUAL = '__manual__';
const field =
  'w-full min-h-[44px] px-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8]';

function FgSelect({
  value,
  photographers,
  label,
  onChange
}: {
  value: string;
  photographers: string[];
  label: string;
  onChange: (fg: string) => void;
}) {
  const current = value?.trim() || 'Unassigned';
  const choices = ['Unassigned', ...photographers];
  if (!choices.includes(current)) choices.push(current);
  return (
    <select
      aria-label={label}
      value={current}
      onChange={e => {
        if (e.target.value !== MANUAL) return onChange(e.target.value);
        const name = window.prompt('Photographer:')?.trim();
        if (name) onChange(name);
      }}
      className={`${field} ${current === 'Unassigned' ? 'border-amber-600/70 text-amber-700' : ''}`}
    >
      {choices.map(fg => (
        <option key={fg} value={fg}>
          {fg}
        </option>
      ))}
      <option value={MANUAL}>Type manually...</option>
    </select>
  );
}

/** Daftar sesi (tampilan baca) dengan penugasan FG langsung per sesi. */
export function SessionSummary({
  sessions,
  photographers,
  onAssignFg
}: {
  sessions: ClientSessionItem[];
  photographers: string[];
  onAssignFg: (index: number, fg: string) => void;
}) {
  const multi = sessions.length > 1;
  return (
    <ul className="space-y-3">
      {sessions.map((s, i) => (
        <li key={s.id} className="space-y-1.5">
          <div className="flex justify-between gap-3 text-sm font-semibold text-[#0E2440]">
            <span className="min-w-0">
              {multi ? `Session ${s.session_no}: ` : ''}
              {s.package_name}
            </span>
            <span className="shrink-0 font-tabular">{formatRupiah(s.package_price || 0)}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#435E7E]">
            <span className="font-mono">{s.session_time} WIB</span>
            {multi && (
              <span className="flex gap-3">
                {s.drive_jpg_subfolder_url && (
                  <a href={s.drive_jpg_subfolder_url} target="_blank" rel="noreferrer" className="min-h-[44px] flex items-center text-sky-600 font-semibold">
                    JPG {s.session_no}
                  </a>
                )}
                {s.drive_raw_subfolder_url && (
                  <a href={s.drive_raw_subfolder_url} target="_blank" rel="noreferrer" className="min-h-[44px] flex items-center text-emerald-600 font-semibold">
                    RAW {s.session_no}
                  </a>
                )}
              </span>
            )}
          </div>
          <FgSelect
            label={`Photographer, session ${s.session_no}`}
            value={s.photographer}
            photographers={photographers}
            onChange={fg => onAssignFg(i, fg)}
          />
        </li>
      ))}
    </ul>
  );
}

/** Editor sesi & add-on di mode Edit Data. */
export function SessionEditor({
  sessions,
  selectedAddons,
  packages,
  addons,
  region,
  location,
  photographers,
  onChange
}: {
  sessions: ClientSessionItem[];
  selectedAddons: string[];
  packages: PackagePlan[];
  addons: AddOnItem[];
  region: Region;
  location: string;
  photographers: string[];
  onChange: (sessions: ClientSessionItem[], selectedAddons: string[], quotaDelta: number) => void;
}) {
  const options = getSessionOptions(packages, addons, region);
  const extras = options.filter(o => isExtraTime(o.name));
  const main = options.filter(o => !isExtraTime(o.name));
  const [convertible] = useState(() => selectedAddons.filter(isExtraTime));
  const legacy = convertible.filter(name => selectedAddons.includes(name));

  const patchSession = (i: number, patch: Partial<ClientSessionItem>, quotaDelta = 0) =>
    onChange(
      sessions.map((s, x) => (x === i ? { ...s, ...patch } : s)),
      selectedAddons,
      quotaDelta
    );

  const addSession = (option: (typeof options)[number], rest = selectedAddons, quotaDelta = option.quota) => {
    const minutes = isExtraTime(option.name) ? extraMinutes(option.name) : 60;
    onChange([...sessions, newSessionFrom(option, sessions, minutes, location)], rest, quotaDelta);
  };

  const setAddonCount = (addon: AddOnItem, step: 1 | -1) => {
    const next = [...selectedAddons];
    if (step === 1) next.push(addon.name);
    else next.splice(next.lastIndexOf(addon.name), 1);
    onChange(sessions, next, step * (addon.edit_quota_addition || 0));
  };

  const catalogNames = new Set(addons.map(a => a.name));
  const orderAddons: AddOnItem[] = [
    ...addons.filter(a => !isExtraTime(a.name)),
    // Add-on lama yang sudah tidak ada di Settings tetap bisa dihapus.
    ...Array.from(new Set(selectedAddons.filter(n => !catalogNames.has(n)))).map(name => ({
      id: name,
      name,
      price: 0,
      requires_approval: false,
      description: ''
    }))
  ];

  const button = 'min-h-[44px] px-4 rounded-full border text-xs font-semibold cursor-pointer';

  return (
    <div className="sm:col-span-2 space-y-3">
      {sessions.map((s, i) => (
        <fieldset key={s.id} className="p-3 rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] space-y-2">
          <legend className="sr-only">Sessions {i + 1}</legend>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1458BA]">
              Sessions {i + 1} · {formatRupiah(s.package_price || 0)}
            </span>
            {sessions.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onChange(
                    sessions.filter((_, x) => x !== i),
                    selectedAddons,
                    -(s.edit_quota || 0)
                  )
                }
                className={`${button} inline-flex items-center gap-1 border-rose-200 text-rose-700`}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete
              </button>
            )}
          </div>

          <select
            aria-label={`Package, session ${i + 1}`}
            value={s.package_id}
            onChange={e => {
              const option = options.find(o => o.id === e.target.value);
              if (!option) return;
              const oldQuota = options.find(o => o.id === s.package_id)?.quota;
              patchSession(
                i,
                {
                  package_id: option.id,
                  package_name: option.name,
                  package_price: option.price,
                  edit_quota: option.quota
                },
                oldQuota === undefined ? 0 : option.quota - oldQuota
              );
            }}
            className={field}
          >
            {!options.some(o => o.id === s.package_id) && (
              <option value={s.package_id}>{s.package_name}</option>
            )}
            <optgroup label="Package">
              {main.map(o => (
                <option key={o.id} value={o.id}>
                  {o.name} ({formatRupiah(o.price)})
                </option>
              ))}
            </optgroup>
            {extras.length > 0 && (
              <optgroup label="Extra Time">
                {extras.map(o => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({formatRupiah(o.price)})
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <SessionTimePicker compact value={s.session_time} onChange={val => patchSession(i, { session_time: val })} />

          <FgSelect
            label={`Photographer, session ${i + 1}`}
            value={s.photographer}
            photographers={photographers}
            onChange={fg => patchSession(i, { photographer: fg })}
          />
        </fieldset>
      ))}

      <div className="flex flex-wrap gap-2">
        {main[0] && (
          <button type="button" onClick={() => addSession(main[0])} className={`${button} border-[#1C73E8]/30 bg-[#F4F9FF] text-[#1458BA]`}>
            + Add session
          </button>
        )}
        {extras.map(o => (
          <button key={o.id} type="button" onClick={() => addSession(o)} className={`${button} border-[#1C73E8]/30 bg-[#F4F9FF] text-[#1458BA]`}>
            + {o.name}
          </button>
        ))}
      </div>

      {legacy.length > 0 && (
        <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 space-y-2">
          <p className="text-xs text-amber-700">
            This older booking recorded {legacy[0]} as an add-on. Turn it into a session so you can choose its photographer.
          </p>
          <button
            type="button"
            onClick={() => {
              const addon = addons.find(a => a.name === legacy[0]);
              const option = extras.find(o => o.name === legacy[0]) || {
                id: addon?.id || legacy[0],
                name: legacy[0],
                price: addon?.price || 0,
                quota: addon?.edit_quota_addition || 0
              };
              const rest = [...selectedAddons];
              rest.splice(rest.indexOf(legacy[0]), 1);
              addSession(option, rest, 0);
            }}
            className={`${button} border-amber-500/60 text-amber-700`}
          >
            Make it a session
          </button>
        </div>
      )}

      {orderAddons.length > 0 && (
        <div className="p-3 rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] space-y-2">
          <span className="text-xs font-bold text-[#1458BA] block">Add-On</span>
          {orderAddons.map(addon => {
            const count = selectedAddons.filter(n => n === addon.name).length;
            return (
              <div key={addon.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 text-[#0E2440]">
                  {addon.name}
                  <span className="block text-[#435E7E]">{formatRupiah(addon.price)}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {count > 0 && (
                    <>
                      <button type="button" aria-label={`Decrease ${addon.name}`} onClick={() => setAddonCount(addon, -1)} className={`${button} w-11 border-[#CFE3FA] text-[#0E2440]`}>
                        -
                      </button>
                      <span className="w-4 text-center text-[#0E2440]">{count}</span>
                    </>
                  )}
                  <button type="button" aria-label={`Add ${addon.name}`} onClick={() => setAddonCount(addon, 1)} className={`${button} w-11 border-[#CFE3FA] text-[#0E2440]`}>
                    +
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
