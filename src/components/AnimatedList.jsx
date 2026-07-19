import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useInView } from 'motion/react'
import FadeDivider from './FadeDivider'

const AnimatedItem = ({ children, delay = 0, index, onMouseEnter, onClick }) => {
  const ref = useRef(null)
  const inView = useInView(ref, { amount: 0.5, triggerOnce: false })
  return (
    <motion.div
      ref={ref}
      data-index={index}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
      initial={{ scale: 0.7, opacity: 0 }}
      animate={inView ? { scale: 1, opacity: 1 } : { scale: 0.7, opacity: 0 }}
      transition={{ duration: 0.2, delay }}
      className="mb-1 cursor-pointer"
    >
      {children}
    </motion.div>
  )
}

const AnimatedList = ({
  items = [],
  onItemSelect,
  showGradients = true,
  enableArrowNavigation = true,
  className = '',
  itemClassName = '',
  displayScrollbar = true,
  initialSelectedIndex = -1,
  divider = false
}) => {
  const listRef = useRef(null)
  const [selectedIndex, setSelectedIndex] = useState(initialSelectedIndex)
  const [keyboardNav, setKeyboardNav] = useState(false)
  const [topGradientOpacity, setTopGradientOpacity] = useState(0)
  const [bottomGradientOpacity, setBottomGradientOpacity] = useState(1)

  const handleItemMouseEnter = useCallback(index => {
    setSelectedIndex(index)
  }, [])

  const handleListMouseLeave = useCallback(() => {
    setSelectedIndex(-1)
  }, [])

  const handleItemClick = useCallback(
    (item, index) => {
      setSelectedIndex(index)
      if (onItemSelect) {
        onItemSelect(item, index)
      }
    },
    [onItemSelect]
  )

  const handleScroll = useCallback(e => {
    const { scrollTop, scrollHeight, clientHeight } = e.target
    setTopGradientOpacity(Math.min(scrollTop / 50, 1))
    const bottomDistance = scrollHeight - (scrollTop + clientHeight)
    setBottomGradientOpacity(scrollHeight <= clientHeight ? 0 : Math.min(bottomDistance / 50, 1))
  }, [])

  useEffect(() => {
    if (!enableArrowNavigation) return
    const handleKeyDown = e => {
      // Global by necessity (items aren't individually focusable), but only
      // meant to refine an existing mouse-hover selection — without this
      // guard it hijacked Tab/arrow keys sitewide even when nothing here
      // was hovered, breaking normal keyboard navigation on the whole page.
      if (selectedIndex === -1) return
      if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault()
        setKeyboardNav(true)
        setSelectedIndex(prev => Math.min(prev + 1, items.length - 1))
      } else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
        e.preventDefault()
        setKeyboardNav(true)
        setSelectedIndex(prev => Math.max(prev - 1, 0))
      } else if (e.key === 'Enter') {
        if (selectedIndex >= 0 && selectedIndex < items.length) {
          e.preventDefault()
          if (onItemSelect) {
            onItemSelect(items[selectedIndex], selectedIndex)
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [items, selectedIndex, onItemSelect, enableArrowNavigation])

  useEffect(() => {
    if (!keyboardNav || selectedIndex < 0 || !listRef.current) return
    const container = listRef.current
    const selectedItem = container.querySelector(`[data-index="${selectedIndex}"]`)
    if (selectedItem) {
      const extraMargin = 50
      const containerScrollTop = container.scrollTop
      const containerHeight = container.clientHeight
      const itemTop = selectedItem.offsetTop
      const itemBottom = itemTop + selectedItem.offsetHeight
      if (itemTop < containerScrollTop + extraMargin) {
        container.scrollTo({ top: itemTop - extraMargin, behavior: 'smooth' })
      } else if (itemBottom > containerScrollTop + containerHeight - extraMargin) {
        container.scrollTo({
          top: itemBottom - containerHeight + extraMargin,
          behavior: 'smooth'
        })
      }
    }
    setKeyboardNav(false)
  }, [selectedIndex, keyboardNav])

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div
        ref={listRef}
        className={`h-full overflow-y-auto ${displayScrollbar ? 'scrollbar-surface' : 'scrollbar-hide'}`}
        onScroll={handleScroll}
        onMouseLeave={handleListMouseLeave}
        style={!displayScrollbar ? { scrollbarWidth: 'none' } : undefined}
      >
        {items.map((item, index) => (
          // Divider is a sibling of AnimatedItem, not nested inside its own
          // highlight box below — putting it inside meant hovering an item
          // painted the hover background right over the divider above it,
          // making the two visually merge instead of the divider reading
          // as a neutral separator between rows.
          <div key={index}>
            {divider && index > 0 ? <FadeDivider strong className="mb-1" /> : null}
            <AnimatedItem
              delay={0.06}
              index={index}
              onMouseEnter={() => handleItemMouseEnter(index)}
              onClick={() => handleItemClick(item, index)}
            >
              <div
                className={`rounded-xl px-3 py-1 transition-colors ${
                  selectedIndex === index ? 'bg-ts-border-strong/40' : ''
                } ${itemClassName}`}
              >
                {item}
              </div>
            </AnimatedItem>
          </div>
        ))}
      </div>
      {showGradients && (
        <>
          <div
            className="absolute top-0 left-0 right-0 h-[24px] bg-gradient-to-b from-ts-surface/70 to-transparent pointer-events-none transition-opacity duration-300 ease"
            style={{ opacity: topGradientOpacity }}
          ></div>
          <div
            className="absolute bottom-0 left-0 right-0 h-[40px] bg-gradient-to-t from-ts-surface/70 to-transparent pointer-events-none transition-opacity duration-300 ease"
            style={{ opacity: bottomGradientOpacity }}
          ></div>
        </>
      )}
    </div>
  )
}

export default AnimatedList
