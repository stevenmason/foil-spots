import { UNCONFIRMED_LABEL, UNCONFIRMED_NOTE, type Run } from './runs';
import type { Hour } from './weather';
import {
  directionVsIdeal, directionWord, light, strengthWord, swellComponentPenalty,
  tideWord as downwindTideWord, type ScoredHour,
} from './scoring';
import { spotSlug, windDirectionNote, type Spot } from './pump-scoring';
import type { SurfSpot } from './surf-spots';
import {
  degreesOutsideWindow, swellDirectionWord, swellSizeWord, tideWord as surfTideWord,
  type SurfScoredHour,
} from './surf-scoring';
import { verdictWord } from './verdict';
import { fmtDayLabel, fmtHour } from './nztime';
import { compass, ft, periodText, tideKnown, tideSince } from './conditions';

// Shared map popup / "why" content for the unified map (downwind run
// lines, surf pins, pump pins on one map) and the list strip
// tooltips, so every surface explains a score in the same words.
// Extracted from Downwind/Pump/Surf when the map unified (22 Dec
// 2026).
//
// One fact, once (Steven, 22 Dec 2026 — Lake Pupuke's popup named
// its wind and "no tide" twice each): the conditions list on each
// popup/tooltip (and the meta line on expanded cards) carries the
// facts; the why-lines below carry only the judgement on those
// facts — ideal/poor, inside/outside the window, what the spot
// wants — never a restatement of the numbers above them.

export type MapDiscipline = 'downwind' | 'surf' | 'pump';
export type MapShow = MapDiscipline | 'all';

export const MAP_SHOW_LABELS: Record<MapShow, string> = {
  downwind: 'Downwind', surf: 'Surf', pump: 'Pump', all: 'All',
};

// Whether the map timeline readout names the tide: only when
// something on screen is tide-scored. Coast runs ignore tide (the
// verdict/popup rule), so an all-coast location (Coromandel) or a
// coast-only area filter must not read "tide falling" over runs
// whose popups deliberately omit it; a lake pump spot
// (tideWeight 0) likewise. Surf spots are tide-scored.
export function mapReadoutTide(
  loc: { tideStation: unknown; runs: { area: string }[];
    surfSpots: unknown[]; pumpSpots: { tideWeight: number }[] },
  show: MapShow, area: string,
): boolean {
  if (!loc.tideStation) return false;
  const runsShown = (show === 'downwind' || show === 'all')
    && loc.runs.some((r) => r.area === 'harbour' && (area === 'all' || area === 'harbour'));
  const surfShown = (show === 'surf' || show === 'all') && loc.surfSpots.length > 0;
  const pumpShown = (show === 'pump' || show === 'all')
    && loc.pumpSpots.some((s) => s.tideWeight > 0);
  return runsShown || surfShown || pumpShown;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const bar = (name: string, v: number) =>
  `<div class="tip-bar"><span>${name}</span><span class="bar"><span class="${light(v)}" style="width:${Math.round(v)}%"></span></span><span>${Math.round(v)}</span></div>`;

// Popup/tooltip head, same layout as the cards (Steven, 25 Dec
// 2026): title with the subtitle under it in one block, score pill
// beside the pair — the subtitle reads inline with the score
// instead of taking its own full-width row under the pill, which
// wasted the space beside the pill and made popups taller. Long
// titles/subtitles wrap inside the block; the pill keeps its
// natural width. Shared by map popups and strip tooltips so the
// two surfaces cannot drift. subtitleHtml is caller-built markup
// (callers escape their own interpolations).
export const tipHead = (name: string, score: number, subtitleHtml: string) =>
  `<div class="tip-head"><div class="tip-head-text"><strong>${esc(name)}</strong>
      <p class="tip-time">${subtitleHtml}</p></div>
      <span class="pill ${light(score)}">${score}<small>${verdictWord(score)}</small></span></div>`;

const head = (name: string, score: number, kind: string, time: Date, extra = '') =>
  tipHead(name, score, `${kind} · ${fmtDayLabel(time)} ${fmtHour(time)}${extra}`);

// --- Downwind runs -------------------------------------------------

const partWord = (v: number) => (v >= 80 ? 'ideal' : v >= 60 ? 'good' : v >= 40 ? 'okay' : v >= 20 ? 'poor' : 'wrong');

export function downwindWhy(run: Run, s: ScoredHour): string[] {
  const h = s.hour;
  const out: string[] = [];
  const dirFit = directionVsIdeal(h.windDir, s.variant);
  const idealRange = `ideal ${dirFit.idealMin}–${dirFit.idealMax}°`;
  out.push(`Direction ${directionWord(dirFit.outsideDeg)} — ${
    dirFit.outsideDeg === 0 ? `inside ${idealRange}` : `${Math.round(dirFit.outsideDeg)}° outside ${idealRange}`}`);
  const strength = strengthWord(h.windKn, s.variant.minWindKn);
  out.push(`Strength ${strength}${strength === 'ideal' || strength === 'good' ? '' : ` — this run wants ${s.variant.minWindKn}+ kn`}`);
  if (run.area === 'lake') {
    // No tide or ocean swell on a lake — direction/strength
    // judgement only, nothing else to name.
  } else if (run.area === 'coast') {
    const comps = h.swells.filter((c) => c.kind !== 'wind');
    // Rank by scoring's own penalty, so the component named here is
    // the one that actually cost the points. Naming which component
    // is the judgement; its height/direction are in the conditions
    // list above, so they are not repeated here.
    const worst = comps.reduce((a, c) => {
      const d = Math.abs(((c.dir - h.windDir + 540) % 360) - 180);
      const penalty = swellComponentPenalty(c.heightM, c.dir, h.windDir);
      return penalty > a.penalty ? { c, d, penalty } : a;
    }, { c: comps[0], d: 0, penalty: -1 });
    if (worst.c) {
      const diff = Math.round(worst.d);
      const label = worst.c.kind === 'primary' ? 'Swell' : 'Swell 2';
      out.push(`Swell ${partWord(s.parts.swell)} — ${label} ${diff}° off the wind${diff > 60 ? ', bumps hard to read' : ', lining up with the run'}`);
    }
  } else if (!tideKnown(h)) {
    out.push('Scored neutrally — no tide data for this hour');
  } else {
    const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
    const building = s.variant.tide === h.tide && since < (s.variant.tideOffsetH ?? 2);
    const word = downwindTideWord(s.parts.tide, building, since);
    out.push(`Tide ${word} — ${building ? 'current still building after slack'
      : s.parts.tide >= 60 ? 'wind against tide, bumps stack up'
      : `this run wants the ${s.variant.tide} tide`}`);
  }
  if (!h.isDay) out.push('Night — excluded from best windows');
  return out;
}

export function downwindPopup(run: Run, s: ScoredHour, slug: string): string {
  const h = s.hour;
  return `<div class="map-popup">
    ${head(run.name, s.score, 'Downwind run', h.time,
      `${s.variantLabel ? ` · ${esc(s.variantLabel)}` : ''}${run.distanceKm ? ` · ${run.distanceKm} km` : ''}${run.unconfirmed ? ` · <span class="unconfirmed-note">${UNCONFIRMED_LABEL}</span>` : ''}`)}
    <ul>
      <li>Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${Math.round(h.windDir)}°), gusting ${Math.round(h.gustKn)} kn</li>
      ${run.area === 'lake' ? ''
        : run.area === 'coast' ? h.swells.map((c) => `<li>${c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'} ${ft(c.heightM)} ${compass(c.dir)}${periodText(c.periodS)}</li>`).join('')
        // Coast runs ignore tide in scoring; naming it here implies
        // it earned the score (same rule as verdict/Best today).
        : `<li>${tideKnown(h) ? `Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''}` : 'Tide unknown'}</li>`}
    </ul>
    <div class="tip-bars">${bar('Direction', s.parts.direction)}${bar('Strength', s.parts.strength)}${run.area === 'lake' ? '' : run.area === 'coast' ? bar('Swell', s.parts.swell) : bar('Tide', s.parts.tide)}</div>
    <ul class="tip-why">${downwindWhy(run, s).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <p class="tip-notes">${esc(run.notes)}</p>
    ${run.unconfirmed ? `<p class="tip-notes unconfirmed-detail"><strong>Unconfirmed run.</strong> ${esc(UNCONFIRMED_NOTE)}</p>` : ''}
    <p class="tip-links"><a href="#/${slug}/downwind?view=list&amp;run=${run.id}">Open run card →</a></p>
  </div>`;
}

// --- Pump / dock start ----------------------------------------------

export function pumpWhy(spot: Spot, h: Hour): string[] {
  const windWord = h.windKn <= 3 ? 'calm — ideal'
    : h.windKn <= 6 ? 'light'
    : h.windKn <= 10 ? 'moderate — hard work for pump foil'
    : h.windKn <= 15 ? 'fresh — poor for pump foil'
    : 'strong — poor everywhere';
  const dirNote = windDirectionNote(spot, h);
  const out = [
    `Wind ${windWord}${
      dirNote === 'good' ? ' · good direction for this spot'
      : dirNote === 'bad' ? ' · bad direction for this spot' : ''}`,
  ];
  if (spot.tideWeight === 0) {
    // Tide not scored at this spot (Lake Pupuke — a lake): the
    // conditions list / card meta already says "no tide or
    // current" once; a why-line repeating it was Steven's report.
  } else if (!tideKnown(h)) {
    out.push('Scored neutrally — no tide data for this hour');
  } else {
    // Judgement on where the tide sits for this spot, not the tide
    // fact itself (conditions list / card meta carry that).
    // Distances as in scoring: relevant "since", other extremum
    // ~6.2h minus it.
    const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
    const distLow = h.tide === 'incoming' ? since : Math.max(0, 6.2 - since);
    const distHigh = h.tide === 'incoming' ? Math.max(0, 6.2 - since) : since;
    const distSlack = Math.min(distLow, distHigh);
    // high-only wording stays neutral about why: Salisbury/Te Atatū
    // are depth, Hobsonville is tidal flow in a ±1h window — the
    // notes carry the reason, this line only judges the timing.
    out.push(spot.tide === 'high-only'
      ? distHigh <= 1 ? 'Near high tide — best here'
        : distLow <= 1 ? 'Near low tide — not usable here'
        : 'Away from high tide — outside the best window here'
      : spot.tide === 'slack-best'
        ? distSlack <= 1 ? 'Near slack tide — best here'
          : distSlack >= 2 ? 'Running tide — hurts here, slack is best'
          : 'Tide starting to run — slack is best here'
        : spot.tide === 'high-best'
          ? distHigh <= 1 ? 'Near high tide — best here' : 'Any tide works here, near high is best'
          : 'Any tide works here');
  }
  if (!h.isDay) out.push('Night — excluded from best windows');
  return out;
}

// Ideal conditions from the spot's own fields, for the expanded
// card (surf's "Rules:" line equivalent): direction ranges read as
// compass spans, tide preference in the same words as pumpWhy.
export function pumpIdealText(spot: Spot): string {
  const span = ([a, b]: [number, number]) => `${compass(a)}–${compass(b)}`;
  const wind = spot.goodWind?.length
    ? `${spot.goodWind.map(span).join(' or ')} wind if it blows`
    : spot.badWind?.length
      ? `avoid ${spot.badWind.map(span).join(' or ')} wind`
      : 'any wind direction';
  const tide = spot.tideWeight === 0 ? 'no tide (lake)'
    : spot.tide === 'high-only' ? 'high tide ±1h'
    : spot.tide === 'slack-best' ? 'slack tide'
    : spot.tide === 'high-best' ? 'near high best, any tide works'
    : 'any tide';
  return `Ideal: little or no wind · ${wind} · ${tide}`;
}

// Slack/tide timing for the pump verdict sub-line, replacing the
// generic "best in little or no wind" (true of every pump hour, so
// it said nothing about this one): where the tide is in its cycle
// and when slack next arrives. Half-cycle ~6.2h, as in scoring.
export function pumpTideTiming(spot: Spot, h: Hour): string {
  if (spot.tideWeight === 0) return 'no tide or current';
  if (!tideKnown(h)) return 'tide unknown';
  const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  const last = h.tide === 'incoming' ? 'low' : 'high';
  const next = h.tide === 'incoming' ? 'high' : 'low';
  if (since < 0.75) return `slack tide near ${last}`;
  const toSlack = 6.2 - since;
  if (toSlack < 0.75) return `slack tide approaching near ${next}`;
  return `tide ${h.tide}, ~${Math.round(since)}h after ${last} · slack in ~${Math.round(toSlack)}h`;
}

export function pumpPopup(spot: Spot, h: Hour, score: number, slug: string): string {
  return `<div class="map-popup">
    ${head(spot.name, score, 'Pump foil spot', h.time)}
    <ul>
      <li>Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${Math.round(h.windDir)}°), gusting ${Math.round(h.gustKn)} kn</li>
      ${spot.tideWeight === 0 ? '<li>No tide or current (lake)</li>' : `<li>${tideKnown(h) ? `Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''} · ${h.seaLevelM.toFixed(1)} m` : 'Tide unknown'}</li>`}
    </ul>
    <ul class="tip-why">${pumpWhy(spot, h).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <p class="tip-notes">${esc(spot.notes)}</p>
    <p class="tip-links"><a href="#/${slug}/dock-start?view=spots&amp;spot=${spotSlug(spot.name)}">Open spot card →</a>
      <span aria-hidden>·</span>
      <a href="https://www.google.com/maps?q=${spot.lat},${spot.lng}" target="_blank" rel="noreferrer">Google Maps ↗</a></p>
  </div>`;
}

// --- Surf foil --------------------------------------------------------

// Ideal swell window for display: a range wrapping past 360 (350–380)
// reads 350–20, an exact 360 stays 360 (same rule as RunCard).
const deg = (d: number) => (d === 360 ? 360 : ((d % 360) + 360) % 360);
export const swellWindowText = (spot: SurfSpot) =>
  `${deg(spot.swellDirIdealDeg[0])}–${deg(spot.swellDirIdealDeg[1])}°`;

export function surfWhy(spot: SurfSpot, s: SurfScoredHour, tideHatM: number): string[] {
  const h = s.hour;
  const lines: string[] = [];
  if (s.dominant) {
    const outside = degreesOutsideWindow(s.dominant.dir, spot.swellDirIdealDeg);
    // Effective height is derived (exposure-scaled), not in the
    // conditions list, so it stays; the raw direction/period are
    // in that list and are not repeated.
    lines.push(
      `Swell ${swellSizeWord(spot, s.effectiveSwellM)} — ${ft(s.effectiveSwellM)} effective,`
      + ` ${outside === 0 ? `inside ideal ${swellWindowText(spot)}` : `${Math.round(outside)}° ${swellDirectionWord(outside)} (${swellWindowText(spot)})`}`,
    );
  } else {
    lines.push('Swell too small — no swell component in the forecast');
  }
  // Wind class is already in the conditions list / card meta, so
  // this line adds only what the class means for the face — plus
  // the strong-offshore caveat the class alone hides.
  const face = s.windClass === 'glassy' ? 'glassy — clean faces'
    : s.windClass === 'offshore' ? (h.windKn > spot.strongOffshoreKn
        ? 'offshore, but strong enough to hold waves up' : 'offshore — clean faces')
    : s.windClass === 'cross-offshore' ? 'cross-offshore — mostly clean'
    : s.windClass === 'cross-shore' ? 'cross-shore — some texture on the face'
    : s.windClass === 'cross-onshore' ? 'cross-onshore — choppy'
    : 'onshore — choppy, bumps hard to read';
  lines.push(`Wind ${face} (offshore is ${compass(spot.offshoreDirDeg)})`);
  lines.push(`Tide — ${surfTideWord(spot, h, tideHatM)}`);
  if (!h.isDay) lines.push('Night — excluded from best windows');
  return lines;
}

export function surfPopup(spot: SurfSpot, s: SurfScoredHour, slug: string, tideHatM: number): string {
  const h = s.hour;
  const tideCounts = spot.tidePreference !== 'any' && spot.tideStrength > 0;
  return `<div class="map-popup">
    ${head(spot.name, s.score, 'Surf foil spot', h.time)}
    <ul>
      ${h.swells.map((c) => `<li>${c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'} ${ft(c.heightM)} ${compass(c.dir)}${periodText(c.periodS)}</li>`).join('')}
      <li>Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${s.windClass}), gusting ${Math.round(h.gustKn)} kn</li>
      <li>${tideKnown(h) ? `Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''} · ${h.seaLevelM.toFixed(1)} m` : 'Tide unknown'}</li>
    </ul>
    <div class="tip-bars">${bar('Swell', s.parts.swell)}${bar('Wind', s.parts.wind)}${tideCounts ? bar('Tide', s.parts.tide) : ''}</div>
    <ul class="tip-why">${surfWhy(spot, s, tideHatM).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <p class="tip-notes">${esc(spot.notes)}</p>
    <p class="tip-links"><a href="#/${slug}/surf-foil?view=spots&amp;spot=${spot.id}">Open spot card →</a>
      <span aria-hidden>·</span>
      <a href="https://www.google.com/maps?q=${spot.lat},${spot.lng}" target="_blank" rel="noreferrer">Google Maps ↗</a></p>
  </div>`;
}
