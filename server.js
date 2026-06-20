// server.js — Shodh backend proxy
// Holds your Anthropic API key safely on the server.
// Deploy to Railway / Render / any Node host.

const express = require('express');
const cors    = require('cors');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve the frontend (public/ folder)
app.use(express.static(path.join(__dirname, 'public')));

// ── Proxy endpoint ──────────────────────────────────────────
app.post('/api/search', async (req, res) => {
  const API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!API_KEY) {
    return res.status(500).json({ error: 'API key not configured on server.' });
  }

  const { query, filter } = req.body;
  if (!query || !query.trim()) {
    return res.status(400).json({ error: 'Query is required.' });
  }

  const filterHint = filter && filter !== 'all'
    ? ` Focus specifically on ${filter}-related websites and pages.`
    : '';

  const prompt = `You are a search engine. The user searched: "${query}".${filterHint}

Use your web_search tool to find real, current, accurate results for this query. Then return ONLY a valid JSON array of 8 to 12 results. No markdown, no explanation, no code fences — just the raw JSON array.

Each result must follow this exact structure:
[
  {
    "title": "Exact page or website title",
    "url": "https://real-working-url.com/optional-path",
    "description": "A specific 1–2 sentence description of what this page contains and why it is relevant to the query.",
    "category": "one of: all, images, videos, news, shopping"
  }
]

Rules:
- Only return real URLs that actually exist
- Descriptions must be specific and informative, not generic
- Vary the category field based on the actual content type
- Return ONLY the JSON array — nothing before or after it`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 2000,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      return res.status(response.status).json({ error: err?.error?.message || `Anthropic API error ${response.status}` });
    }

    const data = await response.json();

    const fullText = (data.content || [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('\n');

    const match = fullText.match(/\[[\s\S]*\]/);
    if (!match) return res.status(502).json({ error: 'Could not parse search results.' });

    let results = [];
    try { results = JSON.parse(match[0]); } catch { return res.status(502).json({ error: 'Malformed results from API.' }); }

    return res.json({ results });

  } catch (err) {
    console.error('Search error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error.' });
  }
});

// ── Lucky search ────────────────────────────────────────────
app.post('/api/lucky', async (req, res) => {
  const API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!API_KEY) return res.status(500).json({ error: 'API key not configured.' });

  const { query } = req.body;
  if (!query) return res.status(400).json({ error: 'Query required.' });

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 300,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{
          role: 'user',
          content: `The user searched for: "${query}". Use web search and return ONLY a JSON object with the single best URL: {"url":"https://..."} — nothing else.`,
        }],
      }),
    });

    const data = await response.json();
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    const urlMatch = text.match(/"url"\s*:\s*"(https?:\/\/[^"]+)"/);
    if (urlMatch) return res.json({ url: urlMatch[1] });
    return res.status(404).json({ error: 'No URL found.' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Catch-all → serve index.html (for SPA routing)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => console.log(`Shodh running on http://localhost:${PORT}`));
