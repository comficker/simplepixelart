/** Scrolls `box` just enough to show all of `row`, below a head of `top` px
 *  that stays put. Not scrollIntoView, which would scroll the page as well. */
export function scrollRowIntoView(row?: Element | null, box?: Element | null, top = 0) {
  if (!row || !box) return
  const r = row.getBoundingClientRect(), b = box.getBoundingClientRect()
  if (r.top < b.top + top) box.scrollTop -= b.top + top - r.top
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom
}
