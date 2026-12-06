import { color, font, radius, shadow } from '../../tokens';
import { fmtDatesTogether } from '../../lib/dates';
import { mayStillRun, nextToEnd, remainingWords, type ProtectionStage } from '../../lib/protection';

/**
 * Every clock on a purchase, drawn on one line in the order they run out,
 * with today marked between what has ended and what is still running.
 *
 * The receipt screen answered "when does the shop's window close?" in a ring
 * and left "and after that?" to three paragraphs under the buttons. This is
 * the same facts as a picture: a rail, a dot per right, the next one to end
 * picked out, and how long each has in a chip. The prose stays below for the
 * detail; this is what a glance reads.
 *
 * A list, because it is one: a screen reader hears "list, 4 items" and each
 * right with its date, in order. The rail and dots are decoration.
 */
export function ProtectionTimeline({ stages, today }: { stages: readonly ProtectionStage[]; today: Date }) {
  if (stages.length === 0) return null;
  const next = nextToEnd(stages);
  const dates = fmtDatesTogether(stages.map((s) => s.ends), today);
  const running = stages.filter((s) => s.live).length;
  // Where today falls: after the last stage that has ended.
  const firstLive = stages.findIndex((s) => s.live);
  const todayAfter = firstLive === -1 ? stages.length - 1 : firstLive - 1;

  return (
    <section
      aria-labelledby="cover-heading"
      data-cover
      style={{ background: color.surface, color: color.ink, borderRadius: radius.cardLg, padding: '16px 18px 8px', marginTop: 14, boxShadow: shadow.raised }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
        <h2 id="cover-heading" style={{ margin: 0, fontSize: 15, fontWeight: 600, color: color.bodyStrong }}>
          What covers this
        </h2>
        <div style={{ fontSize: 12.5, color: color.muted }}>
          {running === 0 ? 'All ended' : `${running} of ${stages.length} still running`}
        </div>
      </div>
      <ol style={{ listStyle: 'none', margin: '10px 0 0', padding: 0 }}>
        {stages.map((s, i) => {
          const isNext = s === next;
          const last = i === stages.length - 1;
          return (
            <li key={s.key} data-stage={s.key} data-live={s.live ? '' : undefined} style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
              {/* The rail: a dot, and the line down to the next one. */}
              <div aria-hidden="true" style={{ width: 16, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div
                  style={{
                    width: isNext ? 14 : 10, height: isNext ? 14 : 10, borderRadius: 999, marginTop: isNext ? 3 : 5, flexShrink: 0,
                    background: s.live ? (isNext ? color.accent : color.accentFigure) : 'transparent',
                    border: s.live ? 0 : `2px solid ${color.borderSoft}`,
                    boxShadow: isNext ? `0 0 0 4px ${color.accentSoft}` : undefined,
                  }}
                />
                {!last && <div style={{ flex: 1, width: 2, marginTop: 4, background: i <= todayAfter ? color.borderSoft : color.surfaceDeep }} />}
              </div>
              <div style={{ flex: 1, minWidth: 0, paddingBottom: last ? 8 : 16 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ fontSize: 14.5, lineHeight: 1.3, fontWeight: 600, color: s.live ? color.ink : color.muted, minWidth: 0 }}>
                    {s.title}
                  </div>
                  <div
                    style={{
                      flexShrink: 0, fontFamily: font.figures, fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: radius.chip, whiteSpace: 'nowrap',
                      background: !s.live ? color.surfaceAlt : isNext ? color.accentSoft : color.surfaceAlt,
                      color: s.live ? color.ink : color.body,
                    }}
                  >
                    {mayStillRun(s) ? 'May have ended' : remainingWords(s.daysLeft)}
                  </div>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.45, color: s.live ? color.bodyStrong : color.muted, marginTop: 2 }}>
                  {s.live ? (s.hedged ? 'Until at least ' : 'Until ') : mayStillRun(s) ? 'No earlier than ' : 'Ended '}
                  {dates[i]}
                  {mayStillRun(s) && ' — add the day it arrived to know'}
                  {isNext && stages.length > 1 && <span style={{ color: color.accentInk, fontWeight: 600 }}> · next to end</span>}
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.45, color: color.muted, marginTop: 1 }}>{s.source}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
