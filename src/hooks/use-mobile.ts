import * as React from "react"

// Product interaction breakpoint: below 1280px use touch-first drawers and
// list-based schedules, even when the navigation still uses a tablet sidebar.
const COMPACT_BREAKPOINT = 1280
const mediaQuery = `(max-width: ${COMPACT_BREAKPOINT - 1}px)`

export type ViewportMode = "mobile" | "tablet" | "desktop"

const MOBILE_BREAKPOINT = 768
const DESKTOP_BREAKPOINT = 1280

export function getViewportMode(width: number): ViewportMode {
  if (width < MOBILE_BREAKPOINT) return "mobile"
  if (width < DESKTOP_BREAKPOINT) return "tablet"
  return "desktop"
}

function subscribe(callback: () => void) {
  const mediaQueryList = window.matchMedia(mediaQuery)

  mediaQueryList.addEventListener("change", callback)

  return () => mediaQueryList.removeEventListener("change", callback)
}

function getSnapshot() {
  return window.matchMedia(mediaQuery).matches
}

function getServerSnapshot() {
  return false
}

export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

function subscribeViewport(callback: () => void) {
  window.addEventListener("resize", callback)
  return () => window.removeEventListener("resize", callback)
}

function getViewportSnapshot() {
  return getViewportMode(window.innerWidth)
}

function getViewportServerSnapshot(): ViewportMode {
  return "desktop"
}

export function useViewportMode() {
  return React.useSyncExternalStore(subscribeViewport, getViewportSnapshot, getViewportServerSnapshot)
}
