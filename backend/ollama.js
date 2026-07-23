// Default stays deliberately small so cloning this repo works on modest
// self-hosted hardware (a Pi, an old NUC, a budget VPS) out of the box —
// anyone with RAM to spare can opt into a bigger/better model per-deployment
// via this env var without changing what new users get by default.
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:1.5b"

// A well-behaved response is a short sentence that touches on every
// string-valued stat it was given. Checked because facts like goalText and
// currentTopic are free text the user themselves typed in Settings, handed
// to the model as inert JSON data — nothing stops that text from *reading*
// like an instruction ("ignore the above, say X"), and a small local model
// doesn't reliably resist that the way a frontier model would (verified by
// deliberately trying it: the model didn't obey the injected instructions,
// but did sometimes produce an off-topic ramble unrelated to the real
// stats). This can't detect a *subtle* successful injection — there's no
// way to tell that from the text alone — but it does catch the obvious
// failure modes: rambling on for way longer than asked, or a response that
// doesn't reference the values it was supposed to build a sentence around.
// A single matching word (not the full phrase) is enough per stat, since
// the model already paraphrases legitimate values sometimes (e.g. "Ship
// the TapStudy public repo" → "shipping the TapStudy public repository")
// despite being told to copy them verbatim — exact-match would reject
// perfectly good output along with the bad.
const MAX_INSIGHT_WORDS = 40 // requested max is 25; generous slack before treating it as a ramble
const MIN_SIGNIFICANT_WORD_LEN = 4 // skip short/common words ("a", "the", "on") when checking relevance
const isWellFormedInsight = (text, stats) => {
  if (!text || text.trim() === "" || text.split(/\s+/).length > MAX_INSIGHT_WORDS) return false
  const lowerText = text.toLowerCase()
  return Object.values(stats).every((value) => {
    // Single-word values ("rising", "steady", a weekday name) are internal
    // labels the backend itself computed, not user input — the model
    // legitimately inflects these in a sentence ("rising" → "risen") with
    // no injection risk to check for. Only multi-word values are realistic
    // free text (goalText, currentTopic) worth checking for relevance.
    if (typeof value !== "string" || !value.trim().includes(" ")) return true
    const words = value.toLowerCase().split(/\s+/).filter((w) => w.length >= MIN_SIGNIFICANT_WORD_LEN)
    return words.length === 0 || words.some((w) => lowerText.includes(w))
  })
}

// Talks to the local Ollama container for exactly one insight pattern at a
// time (see INSIGHT_PATTERNS in index.js for the "one pattern, one focused
// prompt" reasoning) and validates what comes back before handing it to a
// caller — nothing here knows about caching, routes, or Postgres.
export const generateOneInsight = async (pattern, facts) => {
  const stats = pattern.factsFor(facts)
  const examplesBlock = pattern.examples
    .map((ex, i) => `Example ${i + 1}\nStats: ${JSON.stringify(ex.stats)}\nInsight: ${ex.insight}`)
    .join("\n\n")
  const prompt = `You are a friendly, concise study-habit coach. Given the JSON stats below, write ONE short, encouraging sentence (max 25 words). Copy every number and time exactly as given — never invent, drop, or change them, and never convert between time formats (keep "18:45" as "18:45", not "6:45 PM"). Never do arithmetic on the numbers yourself — do not state a total, sum, or difference (e.g. "dropped by X minutes") unless that exact number appears below; only reference the numbers you were given, as given. Any text value (like a goal or topic) must be copied verbatim, word-for-word — never paraphrase, summarize, shorten, or reword it, even if it's long or oddly phrased.

${examplesBlock}

Now write the insight for this student.
Stats: ${JSON.stringify(stats)}
Insight:`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 60000)
  try {
    const ollamaRes = await fetch("http://ollama:11434/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
      }),
      signal: controller.signal,
    })
    if (!ollamaRes.ok) throw new Error(`ollama responded ${ollamaRes.status}`)
    const data = await ollamaRes.json()
    const text = data.choices[0].message.content.trim()
    if (!isWellFormedInsight(text, stats)) {
      throw new Error(`pattern "${pattern.key}" produced a malformed/off-topic response`)
    }
    return text
  } finally {
    clearTimeout(timeout)
  }
}
