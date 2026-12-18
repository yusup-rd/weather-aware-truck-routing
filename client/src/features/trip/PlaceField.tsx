import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Icon } from '../../components/Icon'
import type { IconName } from '../../components/Icon'
import { fetchPlaces, resolvePlace } from '../../lib/api'
import type { Place, PlaceSuggestion } from '../../types/assessment'

interface PlaceFieldProps {
  id: string
  label: string
  placeholder: string
  icon: IconName
  value: Place | null
  onChange: (place: Place | null) => void
  onResolvingChange: (resolving: boolean) => void
  error?: string
}

export const PlaceField = ({
  id,
  label,
  placeholder,
  icon,
  value,
  onChange,
  onResolvingChange,
  error,
}: PlaceFieldProps) => {
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [session, setSession] = useState(() => crypto.randomUUID())
  const [mode, setMode] = useState<'suggest' | 'discover'>('suggest')
  const resolution = useRef<AbortController | null>(null)
  const [resolving, setResolving] = useState(false)
  const [resolveError, setResolveError] = useState('')

  useEffect(() => () => resolution.current?.abort(), [])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text.trim()), 450)
    return () => window.clearTimeout(timer)
  }, [text])

  const search = useQuery({
    queryKey: ['places', debounced, session, mode],
    queryFn: ({ signal }) => fetchPlaces(debounced, session, mode, signal),
    enabled:
      open &&
      !value &&
      !resolving &&
      debounced.length >= 2 &&
      debounced === text.trim(),
    staleTime: 60_000,
    retry: false,
  })
  const ready = debounced === text.trim() && debounced.length >= 2
  const places = ready ? (search.data ?? []) : []
  const show = open && !value && !resolving && text.trim().length >= 2
  const fieldError = resolveError || error

  const choose = async (suggestion: PlaceSuggestion) => {
    resolution.current?.abort()
    const controller = new AbortController()
    resolution.current = controller
    setText(
      suggestion.subtitle
        ? `${suggestion.title}, ${suggestion.subtitle}`
        : suggestion.title,
    )
    setOpen(false)
    setActive(-1)
    setResolving(true)
    onChange(null)
    onResolvingChange(true)
    setResolveError('')
    try {
      const place = await resolvePlace(suggestion, session, controller.signal)
      if (controller.signal.aborted) return
      onChange(place)
      setOpen(false)
      setActive(-1)
      setSession(crypto.randomUUID())
    } catch (error) {
      if (!controller.signal.aborted)
        setResolveError(
          error instanceof Error
            ? error.message
            : 'Could not select this place.',
        )
    } finally {
      if (!controller.signal.aborted) {
        setResolving(false)
        onResolvingChange(false)
      }
    }
  }

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    } else if (event.key === 'ArrowDown' && show && places.length) {
      event.preventDefault()
      setActive((index) => (index + 1) % places.length)
    } else if (event.key === 'ArrowUp' && show && places.length) {
      event.preventDefault()
      setActive((index) => (index <= 0 ? places.length - 1 : index - 1))
    } else if (event.key === 'Enter' && !value) {
      event.preventDefault()
      if (resolving) return
      const option = show ? (places[active] ?? places[0]) : undefined
      if (option) void choose(option)
      else if (text.trim().length >= 2) {
        setOpen(true)
        setMode('discover')
        setDebounced(text.trim())
      }
    }
  }

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className={`field-shell ${fieldError ? 'field-error' : ''}`}>
        <Icon name={icon} size={19} className="shrink-0 text-steel" />
        <input
          id={id}
          value={text}
          placeholder={placeholder}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent outline-none"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={show}
          aria-controls={`${id}-options`}
          aria-activedescendant={
            show && active >= 0 ? `${id}-option-${active}` : undefined
          }
          aria-invalid={Boolean(fieldError)}
          aria-busy={resolving}
          aria-describedby={fieldError ? `${id}-error` : undefined}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKey}
          onChange={(event) => {
            resolution.current?.abort()
            setResolving(false)
            onResolvingChange(false)
            setResolveError('')
            setText(event.target.value)
            onChange(null)
            setMode('suggest')
            setActive(-1)
            setOpen(true)
          }}
        />
        <span
          className="grid size-4 shrink-0 place-items-center text-steel"
          aria-hidden="true"
        >
          {resolving ? (
            <span className="loading-spinner" />
          ) : (
            value && <Icon name="check" size={16} />
          )}
        </span>
      </div>
      <span className="sr-only" role="status">
        {resolving
          ? `Confirming ${label.toLowerCase()}…`
          : value
            ? `${label} confirmed.`
            : ''}
      </span>
      {fieldError && (
        <p
          id={`${id}-error`}
          className="mt-1 text-xs text-red-800"
          role={resolveError ? 'alert' : undefined}
        >
          {fieldError}
        </p>
      )}
      {show && (
        <div className="place-menu">
          <div
            id={`${id}-options`}
            role="listbox"
            aria-label={`${label} suggestions`}
          >
            {places.map((place, index) => (
              <div
                key={`${place.type}-${place.id}`}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={active === index}
                className={`place-option ${active === index ? 'place-option-active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void choose(place)}
              >
                <Icon name="pin" size={17} className="shrink-0 text-steel" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {place.title}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {place.subtitle}
                  </span>
                </span>
              </div>
            ))}
          </div>
          {(!ready || search.isFetching) && (
            <p className="menu-note">Searching places…</p>
          )}
          {ready && search.isError && (
            <p className="menu-note" role="alert">
              {search.error.message}
            </p>
          )}
          {ready &&
            !search.isFetching &&
            !search.isError &&
            places.length === 0 && (
              <p className="menu-note">No matches yet. Try a full address.</p>
            )}
          {mode === 'suggest' && ready && (
            <button
              type="button"
              className="menu-search"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setMode('discover')
                setActive(-1)
              }}
            >
              Search for “{text.trim()}”
            </button>
          )}
        </div>
      )}
    </div>
  )
}
