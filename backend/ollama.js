const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:1.5b"

const MAX_INSIGHT_WORDS = 40
const MIN_SIGNIFICANT_WORD_LEN = 4
const isWellFormedInsight = (text, stats) => {
  if (!text || text.trim() === "" || text.split(/\s+/).length > MAX_INSIGHT_WORDS) return false
  const lowerText = text.toLowerCase()
  return Object.values(stats).every((value) => {
    if (typeof value !== "string" || !value.trim().includes(" ")) return true
    const words = value.toLowerCase().split(/\s+/).filter((w) => w.length >= MIN_SIGNIFICANT_WORD_LEN)
    return words.length === 0 || words.some((w) => lowerText.includes(w))
  })
}

export const generateOneInsight = async (pattern, facts) => {
  const stats = pattern.factsFor(facts)
  const examplesBlock = pattern.examples
    .map((ex, i) => `Example ${i + 1}\nStats: ${JSON.stringify(ex.stats)}\nInsight: ${ex.insight}`)
    .join("\n\n")
  const prompt = `You are a friendly, concise study-habit coach. Given the JSON stats below, write ONE short, encouraging sentence (max 25 words). Copy every number and time exactly as given — never invent, drop, or change them, and never convert between time formats (keep "18:45" as "18:45", not "6:45 PM"). Never do arithmetic on the numbers yourself — do not state a total, sum, or difference (e.g. "dropped by X minutes") unless that exact number appears below; only reference the numbers you were given, as given. Any text value (like a goal or topic) must be copied verbatim, word-for-word — never paraphrase, summarize, shorten, or reword it, even if it's long or oddly phrased. Never mention a goal, topic or subject that is not in the stats, and never write the JSON key names (like "peakDay") in the sentence: say what they mean in plain words.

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
