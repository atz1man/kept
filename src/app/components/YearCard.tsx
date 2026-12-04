import { color, font, radius, shadow } from '../../tokens';
import { fmtDatesTogether } from '../../lib/dates';
import { money } from '../../lib/money';
import { remainingWords } from '../../lib/protection';
import type { YearSummary } from '../../lib/year';
import { ChevronRight } from './Icons';
import { Pressable } from './Pressable';

/**
 * The last twelve months in three figures, at the foot of the list: what
 * came back ("Refunded", not "Money back": that exact line is the celebration
 * screen's, and how the sweeps tell the two apart), what is still covered, and the cover that runs out next.
 *
 * Every row above is one purchase. This is the sum of them, and the answer
 * to whether the app is earning its place — said from receipts already held.
 * The next-to-end line opens its receipt, where the timeline shows the rest.
 */
export function YearCard({ year, today, onOpen }: { year: YearSummary; today: Date; onOpen: (id: string) => void }) {
  const tile = { flex: '1 1 130px', minWidth: 0, background: color.surfaceAlt, borderRadius: radius.card, padding: '12px 14px' } as const;
  const label = { fontSize: 12.5, fontWeight: 600, color: color.muted } as const;
  const figure = { fontFamily: font.figures, fontVariantNumeric: 'proportional-nums', fontSize: 24, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15, marginTop: 2, color: color.ink } as const;
  const note = { fontSize: 12.5, lineHeight: 1.4, color: color.body, marginTop: 2 } as const;
  const next = year.nextToEnd;
  const [nextDate] = next ? fmtDatesTogether([next.stage.ends], today) : [''];

  return (
    <section aria-labelledby="year-heading" data-year style={{ background: color.surface, color: color.ink, borderRadius: radius.cardLg, padding: '16px 16px 14px', marginTop: 22, boxShadow: shadow.raised }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
        <h2 id="year-heading" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: color.bodyStrong }}>Your last 12 months</h2>
        {/* As every row says it: figures about purchases nobody made are labelled. */}
        {year.samples && <span style={{ fontSize: 12, fontWeight: 600, color: color.body, background: color.surfaceAlt, borderRadius: radius.chip, padding: '3px 9px' }}>Samples</span>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
        <div style={tile}>
          <div style={label}>Refunded</div>
          <div data-year-figure="recovered" className="k-display" style={figure}>{money(year.recovered)}</div>
          <div style={note}>{year.returns === 0 ? 'No returns yet' : year.returns === 1 ? 'from 1 return' : `from ${year.returns} returns`}</div>
        </div>
        <div style={tile}>
          <div style={label}>Still covered</div>
          <div data-year-figure="covered" className="k-display" style={figure}>{year.covered === 1 ? '1 thing' : `${year.covered} things`}</div>
          <div style={note}>{year.covered === 0 ? 'Nothing under cover now' : `worth ${money(year.coveredValue)}, by a guarantee or the law`}</div>
        </div>
      </div>
      {next && (
        <Pressable
          className="k-row-plain"
          onClick={() => onOpen(next.id)}
          style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, padding: '10px 12px', minHeight: 44, background: 'transparent', borderRadius: radius.control, textAlign: 'left', color: color.ink }}
        >
          <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.45, color: color.bodyStrong }}>
            <span style={{ fontWeight: 600 }}>Next cover to end:</span> {next.item} — {next.stage.title.toLowerCase()}, until {nextDate} ({remainingWords(next.stage.daysLeft)})
          </span>
          <ChevronRight />
        </Pressable>
      )}
    </section>
  );
}
