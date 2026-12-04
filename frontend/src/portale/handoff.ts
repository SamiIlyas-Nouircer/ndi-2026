// The landing plays its exit, then the page it opens fades the portal's white away.
let pending = false
export const markHandoff = () => {
  pending = true
}
/** True once, for the first page drawn after the landing's exit. */
export const takeHandoff = () => {
  const was = pending
  pending = false
  return was
}
