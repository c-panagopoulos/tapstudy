import { motion } from 'motion/react'

const blobs = [
  {
    color: '#3b82f6',
    size: 560,
    start: { top: '-10%', left: '-5%' },
    animate: { x: [0, 80, 0], y: [0, 60, 0] },
    duration: 22
  },
  {
    color: '#6366f1',
    size: 480,
    start: { top: '20%', right: '-10%' },
    animate: { x: [0, -60, 0], y: [0, 80, 0] },
    duration: 26
  },
  {
    color: '#0ea5e9',
    size: 520,
    start: { bottom: '-15%', left: '30%' },
    animate: { x: [0, 70, 0], y: [0, -50, 0] },
    duration: 30
  }
]

const GradientBackground = ({ transition, className = '', ...props }) => (
  <div className={`absolute inset-0 -z-10 overflow-hidden ${className}`} {...props}>
    {blobs.map((blob, i) => (
      <motion.div
        key={i}
        className="absolute rounded-full opacity-40 blur-[110px]"
        style={{
          width: blob.size,
          height: blob.size,
          backgroundColor: blob.color,
          ...blob.start
        }}
        animate={blob.animate}
        transition={{ duration: blob.duration, ease: 'easeInOut', repeat: Infinity, ...transition }}
      />
    ))}
  </div>
)

export default GradientBackground
