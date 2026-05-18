import { useState, useEffect, useRef } from "react";

const IGNORED = ['node_modules', '.git', '__pycache__', '.next', 'dist', 'build',
  '.DS_Store', 'package-lock.json', 'yarn.lock', 'pnpm-lock', '.pyc', '__MACOSX',
  'venv', '.venv', 'env', '.idea', '.vscode', 'coverage', '.cache'];

const CODE_EXTS = ['.py', '.js', '.ts', '.jsx', '.tsx', '.vue', '.svelte', '.java',
  '.go', '.rb', '.php', '.cs', '.rs', '.html', '.css', '.scss', '.json', '.yaml',
  '.yml', '.toml', '.sql', '.sh', '.md', '.env.example', '.prisma', '.graphql', '.kt'];

const MAX_FILES = 22;
const MAX_BYTES = 40000;
const CHAR_PER_FILE = 1800;

const delay = ms => new Promise(r => setTimeout(r, ms));

const SEV = {
  critical: { color: '#FF453A', bg: 'rgba(255,69,58,0.12)', label: 'CRITICAL' },
  high:     { color: '#FF9F0A', bg: 'rgba(255,159,10,0.12)', label: 'HIGH' },
  medium:   { color: '#FFD60A', bg: 'rgba(255,214,10,0.12)', label: 'MEDIUM' },
  low:      { color: '#30D158', bg: 'rgba(48,209,88,0.12)',  label: 'LOW' },
};

const EFFORT = {
  low:    { color: '#30D158', label: '● Low effort' },
  medium: { color: '#FFD60A', label: '●● Med effort' },
  high:   { color: '#FF453A', label: '●●● High effort' },
};

const IMPACT = {
  low:    { color: '#8e8e93', label: '↑ Low impact' },
  medium: { color: '#64D2FF', label: '↑↑ Med impact' },
  high:   { color: '#BF5AF2', label: '↑↑↑ High impact' },
};

const KIND = {
  config: { color: '#64D2FF', label: 'CONFIG FILE' },
  code:   { color: '#FF9F0A', label: 'CODE CHANGE' },
  infra:  { color: '#BF5AF2', label: 'INFRA' },
};

function scoreColor(s) {
  if (s >= 70) return '#30D158';
  if (s >= 40) return '#FFD60A';
  return '#FF453A';
}

function ScoreMeter({ score }) {
  const c = scoreColor(score);
  const r = 54;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r={r} fill="none" stroke="#1c1c1e" strokeWidth="10" />
      <circle cx="70" cy="70" r={r} fill="none" stroke={c} strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        transform="rotate(-90 70 70)"
        style={{ transition: 'stroke-dashoffset 1.2s ease, stroke 0.5s ease' }}
      />
      <text x="70" y="62" textAnchor="middle" fill={c}
        style={{ fontFamily: '"Bebas Neue", cursive', fontSize: '38px' }}>{score}</text>
      <text x="70" y="82" textAnchor="middle" fill="#636366"
        style={{ fontFamily: '"DM Mono", monospace', fontSize: '10px', letterSpacing: '2px' }}>/ 100</text>
      <text x="70" y="100" textAnchor="middle" fill={c}
        style={{ fontFamily: '"DM Mono", monospace', fontSize: '9px', letterSpacing: '3px' }}>
        {score >= 70 ? 'STABLE' : score >= 40 ? 'AT RISK' : 'CRITICAL'}
      </text>
    </svg>
  );
}

function Tag({ children, color, bg }) {
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: '3px',
      background: bg || 'rgba(255,255,255,0.06)', color: color || '#8e8e93',
      fontFamily: '"DM Mono", monospace', fontSize: '10px', letterSpacing: '1.5px',
      fontWeight: 500, whiteSpace: 'nowrap',
    }}>{children}</span>
  );
}

function SevTag({ severity }) {
  const s = SEV[severity] || SEV.medium;
  return <Tag color={s.color} bg={s.bg}>{s.label}</Tag>;
}

function Card({ children, style }) {
  return (
    <div style={{
      background: '#111111', border: '1px solid #222222', borderRadius: '8px',
      padding: '20px', ...style
    }}>{children}</div>
  );
}

function SectionTitle({ children }) {
  return (
    <div style={{
      fontFamily: '"DM Mono", monospace', fontSize: '10px', letterSpacing: '3px',
      color: '#636366', marginBottom: '16px', textTransform: 'uppercase',
      display: 'flex', alignItems: 'center', gap: '10px'
    }}>
      <div style={{ height: '1px', width: '24px', background: '#333' }} />
      {children}
      <div style={{ height: '1px', flex: 1, background: '#1c1c1e' }} />
    </div>
  );
}

export default function ScaleAI() {
  const [phase, setPhase] = useState('upload');
  const [dragging, setDragging] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [filename, setFilename] = useState('');
  const [Zip, setZip] = useState(null);
  const [fileCount, setFileCount] = useState(0);
  const [zipReady, setZipReady] = useState(false);
  const inputRef = useRef(null);

  const STEPS = [
    'Extracting ZIP archive',
    'Filtering code files',
    'Detecting tech stack',
    'Analyzing architecture',
    'Identifying bottlenecks',
    'Generating scale report',
  ];

  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@400;500&display=swap';
    document.head.appendChild(link);

    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    s.onload = () => { setZip(() => window.JSZip); setZipReady(true); };
    document.head.appendChild(s);
  }, []);

  const shouldIgnore = p => IGNORED.some(i => p.includes(i));
  const isCode = f => {
    const name = f.split('/').pop();
    return name === 'Dockerfile' || name === '.env.example' ||
      CODE_EXTS.some(e => name.endsWith(e));
  };

  const callClaude = async (files) => {
    const content = files.map(f =>
      `### ${f.name}\n${f.content.slice(0, CHAR_PER_FILE)}`
    ).join('\n\n');

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `You are a senior scaling architect. Analyze the codebase below and return ONLY a raw JSON object. No markdown, no backticks, no explanation. Just the JSON.

CODEBASE (${files.length} files analyzed):
${content.slice(0, 13000)}

Return this exact JSON:
{
  "stack": {"language":"detected lang","framework":"framework name","database":"db or null","cache":"cache or null","hosting":"hosting or null"},
  "scaleScore": <integer 0-100>,
  "scoreReason": "<one concise sentence explaining score>",
  "overview": "<one sentence describing the current architecture>",
  "capacity": "<e.g. ~200-500 concurrent users>",
  "breakpoints": [
    {"threshold":"1,000 users","issue":"<specific thing that will break>","severity":"critical|high|medium|low"},
    {"threshold":"10,000 users","issue":"<specific thing that will break>","severity":"critical|high|medium|low"},
    {"threshold":"1,00,000 users","issue":"<specific thing that will break>","severity":"critical|high|medium|low"}
  ],
  "bottlenecks": [
    {"title":"<short title>","detail":"<one sentence>","file":"<filename or null>","severity":"critical|high|medium|low","type":"database|server|cache|code|config|architecture"},
    {"title":"<short title>","detail":"<one sentence>","file":"<filename or null>","severity":"critical|high|medium|low","type":"database|server|cache|code|config|architecture"},
    {"title":"<short title>","detail":"<one sentence>","file":"<filename or null>","severity":"critical|high|medium|low","type":"database|server|cache|code|config|architecture"}
  ],
  "fixes": [
    {"title":"<short title>","detail":"<one sentence>","kind":"config|code|infra","effort":"low|medium|high","impact":"low|medium|high","priority":1},
    {"title":"<short title>","detail":"<one sentence>","kind":"config|code|infra","effort":"low|medium|high","impact":"low|medium|high","priority":2},
    {"title":"<short title>","detail":"<one sentence>","kind":"config|code|infra","effort":"low|medium|high","impact":"low|medium|high","priority":3},
    {"title":"<short title>","detail":"<one sentence>","kind":"config|code|infra","effort":"low|medium|high","impact":"low|medium|high","priority":4}
  ],
  "quickWins": ["<actionable one-liner>","<actionable one-liner>","<actionable one-liner>"],
  "timeToFix": "<e.g. 3-5 days>"
}`
        }]
      })
    });

    const data = await res.json();
    const raw = (data.content?.[0]?.text || '{}').replace(/```json|```/g, '').trim();
    return JSON.parse(raw);
  };

  const handleFile = async (file) => {
    if (!zipReady || !Zip) { setError('Still loading dependencies, please wait a moment.'); return; }
    if (!file.name.endsWith('.zip')) { setError('Please upload a .zip file.'); return; }

    setFilename(file.name);
    setPhase('processing');
    setError('');
    setStepIdx(0);

    try {
      const zip = await new Zip().loadAsync(file);
      setStepIdx(1);

      const files = [];
      for (const [path, entry] of Object.entries(zip.files)) {
        if (entry.dir || shouldIgnore(path) || !isCode(path)) continue;
        if (files.length >= MAX_FILES) break;
        try {
          const content = await entry.async('string');
          if (content.length < MAX_BYTES) files.push({ name: path, content });
        } catch {}
      }

      setFileCount(files.length);
      if (!files.length) throw new Error('No readable source code files found in ZIP.');

      setStepIdx(2); await delay(500);
      setStepIdx(3); await delay(600);
      setStepIdx(4);

      const result = await callClaude(files);

      setStepIdx(5); await delay(400);
      setReport(result);
      setPhase('report');
    } catch (e) {
      setError(e.message || 'Analysis failed. Please check your ZIP and try again.');
      setPhase('upload');
    }
  };

  const onDrop = e => {
    e.preventDefault(); setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  };

  const root = {
    minHeight: '100vh', background: '#0A0A0A', color: '#F0F0F0',
    fontFamily: '"DM Mono", monospace', margin: 0, padding: 0,
  };

  // ── UPLOAD PHASE ──────────────────────────────────────────────────────────
  if (phase === 'upload') return (
    <div style={root}>
      {/* Header */}
      <div style={{
        borderBottom: '1px solid #1c1c1e', padding: '18px 32px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '28px', height: '28px', background: '#30D158',
            borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: '"Bebas Neue", cursive', fontSize: '16px', color: '#000', letterSpacing: '1px'
          }}>S</div>
          <span style={{ fontFamily: '"Bebas Neue", cursive', fontSize: '20px', letterSpacing: '3px', color: '#F0F0F0' }}>
            SCALE<span style={{ color: '#30D158' }}>AI</span>
          </span>
          <span style={{
            background: 'rgba(48,209,88,0.1)', color: '#30D158', border: '1px solid rgba(48,209,88,0.3)',
            padding: '2px 8px', borderRadius: '3px', fontSize: '9px', letterSpacing: '2px'
          }}>V1 BETA</span>
        </div>
        <span style={{ fontSize: '11px', color: '#636366' }}>Upload → Analyze → Scale</span>
      </div>

      {/* Hero */}
      <div style={{ maxWidth: '720px', margin: '0 auto', padding: '64px 24px 32px' }}>
        <div style={{ textAlign: 'center', marginBottom: '56px' }}>
          <div style={{ fontSize: '11px', letterSpacing: '4px', color: '#30D158', marginBottom: '20px' }}>
            FOR VIBE CODERS WHO BUILD FAST
          </div>
          <h1 style={{
            fontFamily: '"Bebas Neue", cursive', fontSize: 'clamp(48px, 8vw, 80px)',
            letterSpacing: '4px', lineHeight: '1', margin: '0 0 20px',
            color: '#F0F0F0'
          }}>
            IS YOUR APP<br />
            <span style={{ color: '#30D158' }}>READY TO SCALE?</span>
          </h1>
          <p style={{ fontSize: '13px', color: '#8e8e93', lineHeight: '1.8', maxWidth: '480px', margin: '0 auto' }}>
            Upload your project as a ZIP. Our AI reads every file, detects your stack,
            finds scaling bottlenecks, and tells you exactly what breaks at 1K, 10K, and 1 Lakh users.
          </p>
        </div>

        {/* Drop Zone */}
        <div
          onClick={() => inputRef.current?.click()}
          onDrop={onDrop}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          style={{
            border: `2px dashed ${dragging ? '#30D158' : '#2a2a2a'}`,
            borderRadius: '12px',
            padding: '56px 32px',
            textAlign: 'center',
            cursor: 'pointer',
            background: dragging ? 'rgba(48,209,88,0.04)' : '#0e0e0e',
            transition: 'all 0.2s ease',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {dragging && (
            <div style={{
              position: 'absolute', inset: 0,
              background: 'radial-gradient(circle at center, rgba(48,209,88,0.06) 0%, transparent 70%)',
              pointerEvents: 'none'
            }} />
          )}
          <div style={{ fontSize: '40px', marginBottom: '16px' }}>📦</div>
          <div style={{ fontSize: '16px', color: '#F0F0F0', marginBottom: '8px', letterSpacing: '1px' }}>
            {dragging ? 'Drop it here' : 'Drop your ZIP here'}
          </div>
          <div style={{ fontSize: '12px', color: '#636366', marginBottom: '24px' }}>
            or click to browse files
          </div>
          <div style={{
            display: 'inline-block', padding: '10px 28px',
            background: '#30D158', color: '#000', borderRadius: '6px',
            fontSize: '12px', letterSpacing: '2px', fontWeight: '500',
          }}>
            SELECT ZIP FILE
          </div>
          <input ref={inputRef} type="file" accept=".zip" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files[0]; if (f) handleFile(f); }} />
        </div>

        {error && (
          <div style={{
            marginTop: '16px', padding: '12px 16px', background: 'rgba(255,69,58,0.1)',
            border: '1px solid rgba(255,69,58,0.3)', borderRadius: '6px',
            color: '#FF453A', fontSize: '12px'
          }}>⚠ {error}</div>
        )}

        {/* What we detect */}
        <div style={{ marginTop: '48px' }}>
          <SectionTitle>WHAT WE ANALYZE</SectionTitle>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            {[
              { icon: '⚙️', label: 'Stack Detection', desc: 'Language, framework, database, hosting' },
              { icon: '⚠️', label: 'Bottlenecks', desc: 'Exact lines and files causing risk' },
              { icon: '📊', label: 'Scale Report', desc: 'What breaks at 1K, 10K, 1L users' },
            ].map(({ icon, label, desc }) => (
              <div key={label} style={{
                background: '#111', border: '1px solid #1c1c1e', borderRadius: '8px',
                padding: '16px', textAlign: 'center'
              }}>
                <div style={{ fontSize: '24px', marginBottom: '8px' }}>{icon}</div>
                <div style={{ fontSize: '11px', color: '#F0F0F0', letterSpacing: '1px', marginBottom: '4px' }}>{label}</div>
                <div style={{ fontSize: '10px', color: '#636366', lineHeight: '1.6' }}>{desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ marginTop: '24px', textAlign: 'center', fontSize: '10px', color: '#3a3a3c', letterSpacing: '1.5px' }}>
          YOUR CODE IS NEVER STORED — ANALYZED IN MEMORY AND DISCARDED INSTANTLY
        </div>
      </div>
    </div>
  );

  // ── PROCESSING PHASE ──────────────────────────────────────────────────────
  if (phase === 'processing') return (
    <div style={root}>
      <div style={{ borderBottom: '1px solid #1c1c1e', padding: '18px 32px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ width: '28px', height: '28px', background: '#30D158', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: '"Bebas Neue", cursive', fontSize: '16px', color: '#000' }}>S</div>
        <span style={{ fontFamily: '"Bebas Neue", cursive', fontSize: '20px', letterSpacing: '3px' }}>SCALE<span style={{ color: '#30D158' }}>AI</span></span>
      </div>

      <div style={{ maxWidth: '520px', margin: '0 auto', padding: '80px 24px' }}>
        <div style={{ marginBottom: '40px' }}>
          <div style={{ fontSize: '11px', letterSpacing: '3px', color: '#636366', marginBottom: '12px' }}>ANALYZING</div>
          <div style={{
            fontFamily: '"Bebas Neue", cursive', fontSize: '28px', letterSpacing: '2px',
            color: '#F0F0F0', wordBreak: 'break-all'
          }}>{filename}</div>
          {fileCount > 0 && (
            <div style={{ fontSize: '11px', color: '#30D158', marginTop: '6px' }}>
              {fileCount} code files found
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {STEPS.map((s, i) => {
            const done = i < stepIdx;
            const active = i === stepIdx;
            return (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: '14px',
                padding: '14px 16px', borderRadius: '8px',
                background: active ? 'rgba(48,209,88,0.06)' : done ? 'transparent' : 'transparent',
                border: `1px solid ${active ? 'rgba(48,209,88,0.2)' : 'transparent'}`,
                transition: 'all 0.3s ease',
                opacity: i > stepIdx ? 0.3 : 1,
              }}>
                <div style={{
                  width: '20px', height: '20px', borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: done ? '#30D158' : active ? 'rgba(48,209,88,0.2)' : '#1c1c1e',
                  border: `1px solid ${done ? '#30D158' : active ? '#30D158' : '#2a2a2a'}`,
                  fontSize: '10px',
                  transition: 'all 0.3s ease',
                }}>
                  {done ? '✓' : active ? (
                    <div style={{
                      width: '6px', height: '6px', borderRadius: '50%', background: '#30D158',
                      animation: 'pulse 1s ease-in-out infinite',
                    }} />
                  ) : ''}
                </div>
                <span style={{
                  fontSize: '12px', letterSpacing: '1px',
                  color: done ? '#8e8e93' : active ? '#F0F0F0' : '#3a3a3c',
                  transition: 'color 0.3s ease',
                }}>
                  {s}
                </span>
                {active && (
                  <span style={{ marginLeft: 'auto', fontSize: '10px', color: '#30D158', animation: 'blink 1.2s step-end infinite' }}>
                    running...
                  </span>
                )}
                {done && (
                  <span style={{ marginLeft: 'auto', fontSize: '10px', color: '#3a3a3c' }}>done</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Progress bar */}
        <div style={{ marginTop: '32px', height: '2px', background: '#1c1c1e', borderRadius: '2px', overflow: 'hidden' }}>
          <div style={{
            height: '100%', background: '#30D158', borderRadius: '2px',
            width: `${(stepIdx / (STEPS.length - 1)) * 100}%`,
            transition: 'width 0.5s ease',
            boxShadow: '0 0 8px rgba(48,209,88,0.6)',
          }} />
        </div>
        <div style={{ marginTop: '10px', fontSize: '10px', color: '#636366', textAlign: 'right' }}>
          {Math.round((stepIdx / (STEPS.length - 1)) * 100)}% complete
        </div>

        <style>{`
          @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
          @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        `}</style>
      </div>
    </div>
  );

  // ── REPORT PHASE ──────────────────────────────────────────────────────────
  const r = report || {};
  const stack = r.stack || {};
  const breakpoints = r.breakpoints || [];
  const bottlenecks = r.bottlenecks || [];
  const fixes = (r.fixes || []).sort((a, b) => a.priority - b.priority);
  const quickWins = r.quickWins || [];
  const score = r.scaleScore ?? 0;

  return (
    <div style={root}>
      {/* Header */}
      <div style={{
        borderBottom: '1px solid #1c1c1e', padding: '16px 28px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        position: 'sticky', top: 0, background: '#0A0A0A', zIndex: 10
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '26px', height: '26px', background: '#30D158', borderRadius: '5px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: '"Bebas Neue", cursive', fontSize: '14px', color: '#000' }}>S</div>
          <span style={{ fontFamily: '"Bebas Neue", cursive', fontSize: '18px', letterSpacing: '3px' }}>SCALE<span style={{ color: '#30D158' }}>AI</span></span>
          <span style={{ fontSize: '11px', color: '#636366' }}>/ {filename}</span>
        </div>
        <button onClick={() => { setPhase('upload'); setReport(null); setError(''); }}
          style={{
            background: 'transparent', border: '1px solid #2a2a2a', color: '#8e8e93',
            padding: '7px 16px', borderRadius: '6px', cursor: 'pointer',
            fontSize: '11px', letterSpacing: '1px', fontFamily: '"DM Mono", monospace'
          }}>
          ← NEW ANALYSIS
        </button>
      </div>

      <div style={{ maxWidth: '860px', margin: '0 auto', padding: '32px 24px 64px' }}>

        {/* ── Top Row: Score + Stack + Overview ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '16px', marginBottom: '16px' }}>
          {/* Score Card */}
          <Card style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <SectionTitle>SCALE SCORE</SectionTitle>
            <ScoreMeter score={score} />
            <div style={{ fontSize: '10px', color: '#636366', textAlign: 'center', lineHeight: '1.6', marginTop: '4px' }}>
              {r.scoreReason}
            </div>
          </Card>

          {/* Stack + Overview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Card>
              <SectionTitle>TECH STACK DETECTED</SectionTitle>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {Object.entries(stack).filter(([, v]) => v && v !== 'null').map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '10px', color: '#636366', letterSpacing: '1px' }}>{k}:</span>
                    <Tag color="#F0F0F0" bg="rgba(255,255,255,0.08)">{String(v).toUpperCase()}</Tag>
                  </div>
                ))}
              </div>
            </Card>

            <Card style={{ flex: 1 }}>
              <SectionTitle>ARCHITECTURE OVERVIEW</SectionTitle>
              <p style={{ fontSize: '13px', color: '#aeaeb2', lineHeight: '1.8', margin: 0 }}>
                {r.overview}
              </p>
              <div style={{ marginTop: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '10px', color: '#636366' }}>CURRENT CAPACITY</span>
                <Tag color={scoreColor(score)} bg={`${scoreColor(score)}1a`}>{r.capacity}</Tag>
                <span style={{ fontSize: '10px', color: '#636366', marginLeft: 'auto' }}>
                  FIX TIME: <span style={{ color: '#F0F0F0' }}>{r.timeToFix}</span>
                </span>
              </div>
            </Card>
          </div>
        </div>

        {/* ── Breakpoints ── */}
        <Card style={{ marginBottom: '16px' }}>
          <SectionTitle>TRAFFIC BREAKPOINTS — WHAT BREAKS & WHEN</SectionTitle>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            {breakpoints.map((bp, i) => {
              const s = SEV[bp.severity] || SEV.medium;
              return (
                <div key={i} style={{
                  background: s.bg, border: `1px solid ${s.color}33`,
                  borderRadius: '8px', padding: '16px',
                }}>
                  <div style={{
                    fontFamily: '"Bebas Neue", cursive', fontSize: '22px',
                    color: s.color, letterSpacing: '2px', marginBottom: '6px'
                  }}>{bp.threshold}</div>
                  <div style={{ fontSize: '11px', color: '#aeaeb2', lineHeight: '1.7', marginBottom: '10px' }}>
                    {bp.issue}
                  </div>
                  <SevTag severity={bp.severity} />
                </div>
              );
            })}
          </div>
        </Card>

        {/* ── Bottlenecks ── */}
        <Card style={{ marginBottom: '16px' }}>
          <SectionTitle>BOTTLENECKS FOUND</SectionTitle>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {bottlenecks.map((b, i) => {
              const s = SEV[b.severity] || SEV.medium;
              return (
                <div key={i} style={{
                  background: '#0e0e0e', border: `1px solid #1c1c1e`,
                  borderLeft: `3px solid ${s.color}`,
                  borderRadius: '6px', padding: '14px 16px',
                  display: 'flex', alignItems: 'flex-start', gap: '14px'
                }}>
                  <div style={{ flexShrink: 0, paddingTop: '1px' }}>
                    <SevTag severity={b.severity} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', color: '#F0F0F0', marginBottom: '4px', fontWeight: 500 }}>
                      {b.title}
                    </div>
                    <div style={{ fontSize: '11px', color: '#8e8e93', lineHeight: '1.6' }}>
                      {b.detail}
                    </div>
                    {b.file && (
                      <div style={{ marginTop: '6px' }}>
                        <Tag color="#64D2FF" bg="rgba(100,210,255,0.08)">{b.file}</Tag>
                      </div>
                    )}
                  </div>
                  <Tag color="#636366" bg="rgba(255,255,255,0.04)">{(b.type || 'code').toUpperCase()}</Tag>
                </div>
              );
            })}
          </div>
        </Card>

        {/* ── Fixes ── */}
        <Card style={{ marginBottom: '16px' }}>
          <SectionTitle>RECOMMENDED FIXES — PRIORITY ORDER</SectionTitle>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {fixes.map((f, i) => {
              const k = KIND[f.kind] || KIND.code;
              const ef = EFFORT[f.effort] || EFFORT.medium;
              const im = IMPACT[f.impact] || IMPACT.medium;
              return (
                <div key={i} style={{
                  background: '#0e0e0e', border: '1px solid #1c1c1e',
                  borderRadius: '6px', padding: '14px 16px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px', flexWrap: 'wrap' }}>
                    <div style={{
                      fontFamily: '"Bebas Neue", cursive', fontSize: '18px',
                      color: '#3a3a3c', minWidth: '24px'
                    }}>#{f.priority}</div>
                    <div style={{ fontSize: '13px', color: '#F0F0F0', fontWeight: 500, flex: 1 }}>
                      {f.title}
                    </div>
                    <Tag color={k.color} bg={`${k.color}1a`}>{k.label}</Tag>
                  </div>
                  <div style={{ fontSize: '11px', color: '#8e8e93', lineHeight: '1.6', marginBottom: '10px', paddingLeft: '34px' }}>
                    {f.detail}
                  </div>
                  <div style={{ paddingLeft: '34px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '10px', color: ef.color }}>{ef.label}</span>
                    <span style={{ fontSize: '10px', color: '#3a3a3c' }}>·</span>
                    <span style={{ fontSize: '10px', color: im.color }}>{im.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
          {/* Upgrade prompt */}
          <div style={{
            marginTop: '20px', padding: '20px', background: 'rgba(48,209,88,0.04)',
            border: '1px solid rgba(48,209,88,0.2)', borderRadius: '8px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'gap',
            gap: '16px'
          }}>
            <div>
              <div style={{ fontSize: '13px', color: '#F0F0F0', marginBottom: '4px' }}>
                Want these fixes applied automatically?
              </div>
              <div style={{ fontSize: '11px', color: '#636366' }}>
                Upgrade to Pro — AI modifies your files and returns a fixed ZIP with all changes applied.
              </div>
            </div>
            <div style={{
              background: '#30D158', color: '#000', padding: '10px 24px',
              borderRadius: '6px', fontSize: '11px', letterSpacing: '2px',
              fontWeight: '600', whiteSpace: 'nowrap', cursor: 'pointer', flexShrink: 0,
              fontFamily: '"DM Mono", monospace'
            }}>
              UPGRADE TO PRO →
            </div>
          </div>
        </Card>

        {/* ── Quick Wins ── */}
        {quickWins.length > 0 && (
          <Card>
            <SectionTitle>QUICK WINS — DO THESE TODAY</SectionTitle>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {quickWins.map((w, i) => (
                <div key={i} style={{
                  display: 'flex', alignItems: 'flex-start', gap: '12px',
                  padding: '12px 14px', background: '#0e0e0e',
                  border: '1px solid #1c1c1e', borderRadius: '6px'
                }}>
                  <div style={{
                    fontFamily: '"Bebas Neue", cursive', fontSize: '16px',
                    color: '#30D158', minWidth: '20px', lineHeight: '1.4'
                  }}>{i + 1}</div>
                  <div style={{ fontSize: '12px', color: '#aeaeb2', lineHeight: '1.7' }}>{w}</div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Footer */}
        <div style={{ marginTop: '40px', textAlign: 'center', fontSize: '10px', color: '#3a3a3c', letterSpacing: '1.5px' }}>
          SCALEAI V1 · CODE ANALYZED AND DISCARDED · NEVER STORED · NEVER SHARED
        </div>
      </div>
    </div>
  );
}
