// Browser page translators (Edge, Chrome) move Vue's text nodes into their
// own <font> wrappers. Vue then calls insertBefore/removeChild with a node
// that is no longer a child of the parent it remembers, the DOM throws, and
// the half-finished patch leaves a component tree that later fails with
// "Cannot destructure property 'bum'" or "reading 'nextSibling'". Seen in GA
// from Edge users translating the English pages.
//
// Same workaround React uses (facebook/react#11538): when the node has moved,
// skip the removal and insert at the end instead of throwing. Vue never
// targets a non-child on purpose, so this only changes what would otherwise
// be a crash.
export default defineNuxtPlugin(() => {
  const proto = Node.prototype as any
  if (proto.__translateGuard) return
  proto.__translateGuard = true

  const removeChild = proto.removeChild
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) {
      if (child.parentNode) child.parentNode.removeChild(child)
      return child
    }
    return removeChild.call(this, child)
  }

  const insertBefore = proto.insertBefore
  proto.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    if (ref && ref.parentNode !== this) return insertBefore.call(this, node, null)
    return insertBefore.call(this, node, ref)
  }
})
