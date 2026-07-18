import { useState } from "react"
import { Info } from "lucide-react"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./animate-ui/components/radix/dialog"
import { IconReact, IconServer, IconDatabase, IconContainer, IconCpu, IconHome } from "./icons"

const stack = [
  { label: "React", Icon: IconReact },
  { label: "Express", Icon: IconServer },
  { label: "PostgreSQL", Icon: IconDatabase },
  { label: "Docker", Icon: IconContainer },
  { label: "Ollama", Icon: IconCpu },
  { label: "Self-hosted", Icon: IconHome },
]

const AboutDialog = () => {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          aria-label="About tapstudy"
          className="text-ts-text-faint hover:text-ts-accent transition-colors"
        >
          <Info size={18} />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>About tapstudy</DialogTitle>
          <DialogDescription>
            A self-hosted study tracker triggered by an NFC tap, with an optional study goal.
            AI-generated insights (a local LLM via Ollama) cover trends, consistency, and
            progress toward your goal, chosen each time for variety — always built from
            numbers precomputed in code, so the model only ever composes the sentence,
            never the arithmetic.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2 justify-center">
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

        <a
          href="https://github.com/c-panagopoulos/TapStudy"
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-ts-accent hover:underline text-center"
        >
          View the full write-up on GitHub →
        </a>
      </DialogContent>
    </Dialog>
  )
}

export default AboutDialog
