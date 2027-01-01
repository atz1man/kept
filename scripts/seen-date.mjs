/**
 * What year a date on screen means, when the screen leaves the year off.
 *
 * The app drops the year from a date in ITS current year, and its "today" is a
 * value it holds, not the clock: an app left open notices midnight on a timer,
 * and a suspended page does not notice at all. Measured five minutes into 2027
 * on a page whose timers had not run: the app was still on 31 December. So no
 * clock, in Node or in the page, says what "31 Dec" on that screen means.
 *
 * This reads the `today` the screen was rendered with, in the same turn as the
 * text. React swaps its committed tree and the DOM in one synchronous step, so
 * nothing can change between the two. It walks down from the root's CURRENT
 * tree to the very element the text came from — never up from the element,
 * whose own pointer may be to the previous render — and takes the `today`
 * props on that path.
 *
 * That is React's internals, and a React upgrade may move them. It then finds
 * nothing, and nothing is "unsure", which is never a pass. So is an element no
 * longer on screen, text React did not put there, or two different todays.
 */
import './uk-clock.mjs';

/* Runs in the page. `read` returns { value, from }: what was read, and the element it was read off. */
function inPage(read) {
  const { value, from } = read() ?? {};
  const unsure = (why) => ({ value: value ?? null, year: null, why });
  if (!from?.isConnected) return unsure('the element is not on screen');
  const key = (el) => Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
  const box = [...document.querySelectorAll('*')].find(key);
  const root = box?.[key(box)]?.stateNode?.current;
  if (!root) return unsure('no React root');
  const textOf = (f) => {
    if (typeof f.memoizedProps === 'string') return f.memoizedProps;
    if (!f.child) {
      const c = f.memoizedProps?.children;
      return typeof f.type === 'string' ? [c].flat().filter((x) => typeof x === 'string' || typeof x === 'number').join('') : '';
    }
    let all = '';
    for (let c = f.child; c; c = c.sibling) all += textOf(c);
    return all;
  };
  const walk = [[root, []]];
  while (walk.length) {
    const [f, above] = walk.pop();
    const props = f.memoizedProps;
    const todays = props && typeof props === 'object' && 'today' in props ? [...above, props.today] : above;
    if (f.stateNode === from) {
      if (textOf(f) !== from.textContent) return unsure('the text is not what React rendered');
      const days = new Set(todays.map((t) => (t instanceof Date && !Number.isNaN(t.getTime()) ? t.toDateString() : 'not a day')));
      if (days.size !== 1 || days.has('not a day')) return unsure(`today is ${days.size ? [...days].join(' and ') : 'missing'}`);
      return { value, year: todays[0].getFullYear(), today: [...days][0] };
    }
    if (f.sibling) walk.push([f.sibling, above]);
    if (f.child) walk.push([f.child, todays]);
  }
  return unsure('the element is not in the committed tree');
}

/** Read something off the screen, with the year the app had when it drew it. */
export const seen = (page, read) => page.evaluate(`(${inPage})(${read})`);

const dayNamed = ({ value, year }) => {
  const m = (value ?? '').trim().match(/^(\d{1,2} [A-Za-z]+)(?: (\d{4}))?$/);
  return m ? `${m[1]} ${m[2] ?? year}` : null;
};
const proven = (s) => Number.isInteger(s.year);

/** 'same', 'different', or 'unsure' when the app's year could not be proven for either. */
export function compareDays(a, b) {
  if (!proven(a) || !proven(b)) return 'unsure';
  const day = dayNamed(a);
  return day !== null && day === dayNamed(b) ? 'same' : 'different';
}

/** Whether a kept row ends with the cover date, written as the app writes it. */
export function compareCover(row, ends, price) {
  if (!proven(row)) return 'unsure';
  const day = ends.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const words = ends.getFullYear() === row.year ? day : `${day} ${ends.getFullYear()}`;
  return row.value.endsWith(`covered until ${words}${price}`) ? 'same' : 'different';
}
