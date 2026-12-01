import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

export const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

export function useExit(ref: RefObject<Element | null>, closing: boolean, finish: () => void) {
  const onFinish = useRef(finish)
  useLayoutEffect(() => { onFinish.current = finish }, [finish])
  useLayoutEffect(() => {
    const node = ref.current
    if (!closing || !node) return
    const media = matchMedia(reducedMotionQuery)
    const milliseconds = (time: string) => parseFloat(time) * (time.endsWith('ms') ? 1 : 1000)
    const styles = getComputedStyle(node)
    const delays = styles.transitionDelay.split(',').map(time => milliseconds(time.trim()))
    const duration = Math.max(...styles.transitionDuration.split(',').map((time, index) =>
      milliseconds(time.trim()) + delays[index % delays.length]))
    if (media.matches || !duration) {
      onFinish.current()
      return
    }
    let finished = false
    const complete = () => {
      if (finished) return
      finished = true
      onFinish.current()
    }
    const onTransitionEnd = (event: Event) => {
      if (event instanceof TransitionEvent && event.target === node && event.propertyName === 'opacity' && !event.pseudoElement) complete()
    }
    const onMotionChange = () => { if (media.matches) complete() }
    const timer = window.setTimeout(complete, duration + 34)
    node.addEventListener('transitionend', onTransitionEnd)
    media.addEventListener('change', onMotionChange)
    return () => {
      window.clearTimeout(timer)
      node.removeEventListener('transitionend', onTransitionEnd)
      media.removeEventListener('change', onMotionChange)
    }
  }, [closing, ref])
}

export function usePresence<T>(value: T | undefined, ref: RefObject<Element | null>, onExited?: () => void) {
  const last = useRef(value)
  const [present, setPresent] = useState(value !== undefined)
  const wasPresent = useRef(present)
  useLayoutEffect(() => {
    if (value !== undefined) {
      last.current = value
      setPresent(true)
    }
  }, [value])
  const closing = value === undefined && present
  useExit(ref, closing, () => setPresent(false))
  useLayoutEffect(() => {
    const exited = wasPresent.current && !present && value === undefined
    wasPresent.current = present
    if (exited) onExited?.()
  }, [onExited, present, value])
  return { value: value ?? (present ? last.current : undefined), closing }
}
