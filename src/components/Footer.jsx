import { motion } from "motion/react"
import { fadeUp } from "../lib/animations"
import { IconReact, IconServer, IconDatabase, IconHome, IconContainer, IconCpu } from "./icons"

const GitHubIcon = () => (
  <svg width="18" height="18" viewBox="0 0 19 19" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd" d="M9.356 1.85C5.05 1.85 1.57 5.356 1.57 9.694a7.84 7.84 0 0 0 5.324 7.44c.387.079.528-.168.528-.376 0-.182-.013-.805-.013-1.454-2.165.467-2.616-.935-2.616-.935-.349-.91-.864-1.143-.864-1.143-.71-.48.051-.48.051-.48.787.051 1.2.805 1.2.805.695 1.194 1.817.857 2.268.649.064-.507.27-.857.49-1.052-1.728-.182-3.545-.857-3.545-3.87 0-.857.31-1.558.8-2.104-.078-.195-.349-1 .077-2.078 0 0 .657-.208 2.14.805a7.5 7.5 0 0 1 1.946-.26c.657 0 1.328.092 1.946.26 1.483-1.013 2.14-.805 2.14-.805.426 1.078.155 1.883.078 2.078.502.546.799 1.247.799 2.104 0 3.013-1.818 3.675-3.558 3.87.284.247.528.714.528 1.454 0 1.052-.012 1.896-.012 2.156 0 .208.142.455.528.377a7.84 7.84 0 0 0 5.324-7.441c.013-4.338-3.48-7.844-7.773-7.844" />
  </svg>
)

const LinkedInIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125M7.114 20.452H3.558V9h3.556zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0z" />
  </svg>
)

const stack = [
  { label: "React", Icon: IconReact },
  { label: "Express", Icon: IconServer },
  { label: "PostgreSQL", Icon: IconDatabase },
  { label: "Docker", Icon: IconContainer },
  { label: "Ollama", Icon: IconCpu },
  { label: "Self-hosted", Icon: IconHome }
]

const buildTag = import.meta.env.VITE_BUILD_TAG

const Footer = () => (
  <motion.div
    variants={fadeUp}
    className="flex flex-col gap-3 border-t border-ts-border pt-4"
  >
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
      <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
        <span className="text-[11px] text-ts-text-faint mr-1">Built with</span>
        {stack.map(({ label, Icon }) => (
          <span
            key={label}
            className="flex items-center gap-1.5 text-[11px] text-ts-text-muted bg-ts-surface rounded-full px-2.5 py-1"
          >
            <Icon size={12} />
            {label}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-4">
        <a
          href="https://github.com/c-panagopoulos"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub"
          className="text-ts-text-faint hover:text-ts-accent transition-colors"
        >
          <GitHubIcon />
        </a>
        <a
          href="https://www.linkedin.com/in/c-panagopoulos/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="LinkedIn"
          className="text-ts-text-faint hover:text-ts-accent transition-colors"
        >
          <LinkedInIcon />
        </a>
      </div>
    </div>
    {buildTag && (
      <p className="text-[10px] text-ts-text-faint text-center sm:text-left">
        build {buildTag}
      </p>
    )}
  </motion.div>
)

export default Footer
