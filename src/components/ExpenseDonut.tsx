import { categoryOf, donutSegments, formatHKD, type Category } from '../lib/expenses'

const R = 46
const C = 2 * Math.PI * R

/** 當月各分類佔比；中間顯示總支出，大額數字自動縮字避免溢出內環。 */
export function ExpenseDonut({ cats, total }: { cats: { category: Category; total: number }[]; total: number }) {
  const segs = donutSegments(cats, C)
  const formatted = formatHKD(total)
  const compactClass = formatted.length >= 10 ? ' compact-xl' : formatted.length >= 8 ? ' compact-md' : ''
  return (
    <figure className="exp-donut" aria-label={`總支出 ${formatted}`}>
      <svg viewBox="0 0 120 120" role="img">
        <circle cx="60" cy="60" r={R} className="exp-donut-empty" />
        {segs.map((s) => (
          <circle key={s.category} cx="60" cy="60" r={R} className="exp-donut-seg" data-category={s.category} data-pct={s.pct}
            stroke={categoryOf(s.category).color} strokeDasharray={`${s.length} ${C - s.length}`} strokeDashoffset={-s.offset} />
        ))}
      </svg>
      <figcaption>
        <span className="muted small">總支出</span>
        <b className={compactClass}>{formatted}</b>
      </figcaption>
    </figure>
  )
}
