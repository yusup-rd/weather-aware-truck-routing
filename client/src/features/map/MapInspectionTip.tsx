import { useEffect, useMemo, useState } from 'react'
import type { Ref } from 'react'
import type { TooltipDetails } from '../../types/tooltip'
import { TooltipContent } from '../../components/TooltipContent'
import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
  FloatingPortal,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react'

interface MapInspectionTipProps {
  anchor: HTMLElement
  x: number
  y: number
  details: TooltipDetails
  contentRef: Ref<HTMLDivElement>
  onPointerLeave: () => void
}

export const MapInspectionTip = ({
  anchor,
  x,
  y,
  details,
  contentRef,
  onPointerLeave,
}: MapInspectionTipProps) => {
  const [arrowElement, setArrowElement] = useState<SVGSVGElement | null>(null)
  const reference = useMemo(
    () => ({
      contextElement: anchor,
      getBoundingClientRect: () => {
        const bounds = anchor.getBoundingClientRect()
        return new DOMRect(bounds.left + x, bounds.top + y, 0, 0)
      },
    }),
    [anchor, x, y],
  )
  const { refs, floatingStyles, isPositioned, context } = useFloating({
    open: true,
    strategy: 'fixed',
    placement: 'top',
    middleware: [
      offset(12),
      flip({ padding: 12 }),
      shift({ padding: 12, crossAxis: true }),
      arrow({ element: arrowElement }),
    ],
    whileElementsMounted: autoUpdate,
  })
  const { setPositionReference } = refs
  useEffect(() => {
    setPositionReference(reference)
  }, [reference, setPositionReference])

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        className="info-tooltip map-inspection"
        role="tooltip"
        style={{
          ...floatingStyles,
          visibility: isPositioned ? 'visible' : 'hidden',
        }}
      >
        <FloatingArrow
          ref={setArrowElement}
          context={context}
          className="info-tooltip-arrow"
        />
        <div
          ref={contentRef}
          className="info-tooltip-content"
          onPointerLeave={onPointerLeave}
        >
          <TooltipContent details={details} />
        </div>
      </div>
    </FloatingPortal>
  )
}
