# Design

## Source of truth

Status: Active
Date: 2026-10-07
Product surfaces: beta login, recording view, processing state, review view, coach report, analysis accordion, transcript, playback bar, F1 say-it-better flow, F2 history and progress view.
Evidence reviewed: `handoff.md` sections 1-5, `docs/FEATURES.md`, `frontend/package.json`, `frontend/src/App.tsx`, `frontend/src/styles.css`, `frontend/src/components/RecordView.tsx`, `frontend/src/components/ReviewView.tsx`, `frontend/src/components/CoachReport.tsx`, `frontend/src/components/AnalysisPanel.tsx`, `frontend/src/components/StatsStrip.tsx`, `frontend/src/components/RateChart.tsx`, `frontend/src/lib/api.ts`, recent git history, `frontend/public/logo.svg`, `docs/assets/logo-lockup.svg`, root coordination notes on F1 implementation choices and F2 session ownership, in-app mobile baseline screenshot at 463px width.
Reference reviewed: https://anotify.space/#/ (live browser): mint-to-cream-to-peach gradient, navy editorial serif title, italic emphasis, translucent rounded instruction panel, generous spacing. This redesign adapts that visual language to the existing elo practice workflows.

Evidence absent: no Storybook, no formal screenshot baseline suite, no product analytics, no formal brand guide beyond the current CSS and product docs.

## Brand

Personality: calm Chinese coach for English presentation practice; precise, private, encouraging, and performance-minded. elo should feel like a focused rehearsal studio rather than a classroom scoreboard.

Trust signals: evidence-first feedback, clickable timestamps, local-only video analysis, clear beta gate, short Chinese explanations, English examples that can be copied into speech practice, visible fallback states when AI/TTS/microphone paths fail.

Avoid: ranking users against others, shame scores, judgmental emotion labels, real-event live prompting, verbose AI teaching copy, stock education visuals, generic white SaaS dashboards, purple-blue AI gradients, decorative blobs, and unrelated marketing content. An editorial heading may introduce the practice workspace.

## Product goals

Goals:
- Help Chinese-native students improve English presentation delivery with evidence they can replay.
- Turn each issue into an immediate practice action: quote, why, fix, rehearse, compare.
- Make progress visible across sessions without creating social comparison pressure.
- Keep the UI short, bilingual, and fast enough for a student practicing before class.

Non-goals:
- Do not become a teleprompter for live graded situations.
- Do not add broad courseware, question banks, resume writing, or pass guarantees.
- Do not make F1 rerecordings new formal sessions or pollute the main timeline.
- Do not expose raw video frames or imply uploaded camera footage.

Success signals:
- F1: from "跟读这句" to a three-track comparison in 90 seconds or less.
- F1: original, model, and rerecord clips are clearly labeled and replayable.
- F1: TTS and microphone failures explain the problem in Chinese and leave the card usable.
- F2: history opens in one second or less and remains readable after one session or three-plus sessions.
- F2: trend points deep-link accurately to the original review session.
- F2: only the current user's owned sessions appear in history; old unowned sessions are not auto-included.
- F2: missing historical metrics render as unknown/evidence missing, never as zero.
- F2: mobile history adapts to one column or horizontal chart scrolling without text collisions.

## Personas and jobs

Primary persona: Chinese-native university student rehearsing an English presentation, defense, or class speech. They may be anxious, time-limited, and translating in their head while speaking.

Secondary persona: student preparing for Q&A or interview-style questioning. They need concise answer structure, STAR reminders, and direct ways to retry a question.

Jobs:
- Record or upload a short English rehearsal.
- See where delivery broke down and replay the exact moment.
- Hear a better version and imitate it immediately.
- Compare this week with earlier sessions to see confidence backed by data.

Contexts of use: laptop or desktop before rehearsal, phone for quick practice, camera optionally enabled for gaze/expression analysis, beta login enabled for internal testing.

## Information architecture

Current screens:
- Login: editorial introduction plus invitation-only access form.
- Record: serif introduction, two-column recording workspace and numbered practice guide; scenario toggle, topic input, microphone, upload, optional camera.
- Processing: staged analysis feedback.
- Review: session header, stats strip, timeline, coach report, analysis accordion, transcript, fixed playback bar.

F1 additions:
- Add "跟读这句" as a compact action beside `fix_en` in growth cards.
- Open an inline rehearsal tray inside the same growth card instead of navigating away.
- Tray sequence: browser Web Speech English demonstration, single-sentence recording, then three-track comparison.
- Trigger TTS only after the user clicks "跟读这句"; select an English voice when available, expose retry when synthesis fails, and keep the English text visible.
- Original track uses an accurate matched-words bounded clip from the session audio with about 0.3s lead-in context.
- Rerecord output stays as an in-memory browser blob inside this tray. It must not create a new formal session, hit the history list, or appear in the main timeline.

F2 additions:
- Add a History entry point in the authenticated navbar, near "新练习".
- New History screen: recent practice list plus a trend module and weekly crutch-word card.
- Trend module supports four metrics: filler rate, note-looking ratio, monotone range in semitones, net speech rate.
- Clicking a list row or chart point navigates to `?s=<id>` review.
- History is personal practice evidence. The data source must filter by session owner cookie/account; if legacy sessions lack ownership, show only new owned sessions or an explicit migration state.

Hierarchy:
- Review remains the primary "truth" screen.
- F1 lives at the moment of correction inside `02 · 需要改进`.
- F2 lives as longitudinal evidence, one navigation level above individual review sessions.

## Design principles

Evidence before advice: every coaching action starts from a quote, timestamp, audio segment, or observed metric.

Practice in place: avoid moving users away from the moment that motivated practice. For F1, the card expands where the fix was found.

Quiet confidence: reinforcement should be specific, restrained, and evidence-bound. Without measured comparison evidence, F1 rerecord completion uses neutral copy only, never a public score or humiliating grade.

Editorial clarity: use the Anotify reference’s serif headings, italic emphasis, generous spacing, pastel background and translucent panels. Keep practical controls immediately accessible and feedback evidence-bound.

Privacy as UI: camera and audio handling must be visible in context, not hidden in settings.

Mobile stays useful: the main task should work on phone width, including history scanning and single-sentence practice.

## Visual language

Color: light mint, cream and peach page gradient with deep ink text; translucent warm-white panels. Shared semantic accent tokens remain named --amber, --teal and --rose for compatibility, with darker values suitable for light surfaces. Exact values live in frontend/src/styles.css.

Typography: Georgia/Times serif for English editorial headings, Songti/PingFang fallbacks for Chinese headings, existing system sans for controls and body, system mono for timestamps and metrics. No remote fonts.

Spacing: generous page intro; centered 1240px workspace. Desktop recording card and numbered guide use two columns; mobile stacks them. Review remains evidence-dense.

Shape and elevation: translucent panels, fine borders, 16px principal panel corners, subtle shadows. Avoid deeply nested cards.

Motion: existing Framer Motion patterns use 0.22s page fades and spring cards around stiffness 260-320, damping 24-26. New interactions should use the same feel. High-impact moments: opening the F1 rehearsal tray, recording start/stop, comparison track completion, metric change on history load. Use `prefers-reduced-motion` to remove pulsing and spring travel.

Imagery and iconography: current UI uses the elo logo, inline microphone SVG, text chips, and simple play glyphs. Prefer consistent icon buttons for play, record, stop, retry, and history once an icon set is available. Until then, use existing button language and accessible labels.

## Components

Existing components:
- `RecordView`: primary capture surface with scenario radio chips, topic input, microphone, audio meter, upload, optional camera.
- `ReviewView`: review orchestration, polling banner, audio player, session header, replay seek.
- `CoachReport`: numbered coach sections with animated card reveals and quote/fix cards.
- `AnalysisPanel`: accordion grouped into strengths, improvements, and delivery evidence.
- `StatsStrip`: animated metric cards.
- `TimelineRibbon`, `TranscriptList`, `RateChart`, `PitchChart`, `GazeHeatmap`: evidence playback and visualization.

F1 components:
- `SayItBetterAction`: compact action placed in each growth card when `fix_en` exists.
- `RehearsalTray`: inline card expansion with three phases: demo, record, compare.
- `ComparisonTrack`: stable-width audio row for original, example, and rerecord, each with label, play button, duration/loading/error state.
- `SingleSentenceRecorder`: single-purpose recording control that works while camera sampling remains available.

F2 components:
- `HistoryView`: authenticated screen for longitudinal practice.
- `SessionHistoryList`: date, scene, question/title, duration, and compact metrics.
- `ProgressTrend`: segmented metric switcher plus responsive SVG trend chart.
- `WeeklyCrutchCard`: top crutch words, count trend, and replacement phrases.

Token ownership: shared color, radius, spacing, focus, and motion tokens live in `frontend/src/styles.css`. Component-specific layout classes can live there until the project introduces CSS modules or component-scoped styles.

## Accessibility

Target standard: WCAG 2.1 AA for contrast, keyboard access, labels, focus visibility, and reduced motion.

Keyboard and focus:
- All playback, recording, retry, metric switch, chart point, and history row actions must be reachable by keyboard.
- Use visible focus rings with amber or teal outlines; do not rely on hover-only affordances.
- Keep radio semantics for scenario chips and use tab/arrow behavior if the control becomes more complex.

Contrast:
- Preserve high-contrast ink text on light surfaces; accents must have sufficient contrast.
- Rose and teal text must stay legible against panel backgrounds.
- Trend charts need shape, labels, or markers in addition to color.

Semantics:
- Recording status should announce as status text, not only visual meter movement.
- F1 loading, TTS unavailable, microphone denied, and rerecord success states should use clear Chinese messages.
- History charts should expose the active metric and point summary through buttons or an accessible table fallback.

Reduced motion and sensory concerns:
- Respect `prefers-reduced-motion` for pulsing microphone rings, staggered card reveals, animated numbers, and chart path animations.
- Do not autoplay loud audio unexpectedly. Starting TTS after clicking "跟读这句" is acceptable; replay controls remain explicit.

## Responsive behavior

Breakpoints:
- Existing review grid collapses below 900px; keep this threshold unless visual testing proves another value.
- Stats strip should use two columns on mobile with smaller card spacing.
- Fixed playbar uses `width: min(640px, calc(100vw - 40px))`; F1 trays must avoid being hidden behind it.

Desktop:
- Review keeps two columns: coach report left, analysis/transcript right.
- F1 tray can show three comparison tracks in one row when width allows.
- F2 history can use list left and trend panel right, with the weekly crutch card below or beside the chart.

Tablet and mobile:
- F1 comparison tracks stack vertically with equal-height controls.
- F2 history becomes single column; trend chart can horizontally scroll or reduce x-axis labels.
- Stats cards remain a compact two-column grid at phone width.
- Touch targets should be at least 44px high for play, record, retry, and metric toggles.
- Long English fixes and Chinese questions must wrap cleanly without resizing buttons or overlapping chart labels.

Hover and touch differences:
- Hover can reveal subtle borders or translate controls by 1px.
- Touch must show persistent labels and visible states; no essential function can be hover-only.

## Interaction states

Loading:
- Current processing uses spinner plus staged steps. Reuse short staged feedback for F1 TTS generation and F2 history loading.
- F1 demo-loading copy: "正在准备示范音频…".
- F2 loading should use skeleton rows or subdued panels rather than a blank screen.

Empty:
- F1 unavailable when `fix_en` is absent: do not render the action.
- F2 with one session: show a single point and copy "再练两次，曲线会更清楚。"
- F2 with zero sessions: offer the record view action rather than an empty chart.

Error:
- TTS unavailable: "示范音频暂时不可用，英文改写仍可跟读。"
- Microphone denied: "无法访问麦克风，请允许后再录这一句。"
- Rerecord too short: "这一句太短，再说完整一点。"
- History load failed: "练习历史加载失败，请稍后重试。"
- Missing history metric: "这项当时未记录。"

Success:
- F1 rerecord complete: reveal comparison tracks and use neutral encouragement such as "录好了，听听这一次。"
- F2 trend improved: show directional evidence without ranking, for example "本周填充词率下降 6 个百分点。"

Disabled:
- Disable record and retry buttons while the recorder or upload is busy.
- Keep disabled controls visible with clear opacity and no pointer cursor.

Offline or slow network:
- F1 should keep the original/fix visible even if TTS fails.
- F2 should fail gracefully and not block the record/review workflow.

## Content voice

Tone: Chinese coach, short and specific. Praise before advice when possible. Avoid moralizing, diagnosis, and long explanations.

Terminology:
- Use "练习", "复盘", "卡壳", "试着这样说", "跟读这句", "原句", "示范", "重录", "进步曲线".
- Use English only for the student's spoken phrase, example replacement, or question content.

Microcopy rules:
- Chinese conclusion or `why_zh` style copy stays short; product docs cap AI `why_zh` at 25 Chinese characters.
- Prefer verbs over labels: "重录", "回放", "练这题".
- Do not explain interface mechanics in visible app copy unless failure recovery needs it.
- Avoid scores for F1. Do not fabricate improvement after rerecording; use neutral practice copy unless the product has measured comparison evidence.

## Implementation constraints

Framework and styling: React 18, Vite, TypeScript, Framer Motion, plain CSS in `frontend/src/styles.css`. Existing API types live in `frontend/src/lib/api.ts`. Pure logic belongs in `frontend/src/lib/` with Vitest coverage; components own rendering and state only.

Backend and data contract constraints:
- Backend fields must stay synchronized across schemas, engine, tests, and frontend API types.
- Session JSON currently drives the review screen: moments, stats, rate/pitch/gaze series, coach cards, and audio URL.
- F1 demonstration uses browser Web Speech on click with an English voice and retry path.
- F1 original playback should derive a matched-words bounded clip from the session audio, starting about 0.3s before the matched quote.
- F1 rerecording stays as an in-memory blob and must not create new formal sessions.
- F2 needs a history endpoint or equivalent data source with session list, metric series, and cross-session crutch aggregation.
- F2 history must be owner-scoped. A shared backend list is not acceptable for the user-facing history screen; legacy unowned sessions need a migration or exclusion policy.
- Historical metrics are nullable. A missing gaze, prosody, or derived metric is "unknown", not `0`, and charts should show a gap or unavailable state.

Performance:
- Keep F2 history under one second to first useful render.
- Avoid adding large UI dependencies for F1/F2.
- Charts should render from compact data and avoid layout shifts.

Compatibility:
- Local frontend build requires `npm run build`; Vite dev uses port 5173 with `/api` proxy to 8000.
- Live recording must convert to WAV before upload.
- Timestamp replay convention seeks 0.3-0.4s before target time for context.
- Camera frames are analyzed locally; only compact gaze series may be sent.

Testing and screenshots:
- Add focused Vitest tests for new pure logic, reducer/state machines, and API mapping.
- Add component tests for F1 failure states and F2 empty/single/multiple-session states.
- Verify desktop and mobile responsive views manually or with browser screenshots before claiming visual completion.
- Check console errors during render and interaction smoke tests.

## Open questions

- [ ] Owner: QA. Impact: iPhone Safari and Android Chrome physical microphone/camera sessions need device verification; local API mocks and responsive browser checks are complete.

## F2 implementation decisions

- `/api/history` returns compact typed summaries (date, topic, scenario, duration, four nullable metrics, crutch counts, retention days); no audio or transcript is returned in this list.
- A signed browser identity is initialized during auth preflight/login before long audio requests. New session details/audio use the same ownership boundary. Legacy unowned deep links remain accessible through the existing beta gate and are excluded from personal history.
- The server reuses analysis evidence: filler count / word count in percent, gaze note ratio in percent, valid prosody range in semitones, net WPM. Missing evidence stays nullable. Weak events count occurrences; aggregate crutch events are not counted again.
- The UI compares the latest valid metric to the previous valid metric in the same scenario. The weekly card uses the local Monday calendar week and short static English replacement phrases with source-session links.
- Charts have numeric/date axes, null gaps, single visible points and 44px keyboard/touch point controls. Desktop and 375px phone-width QA confirm readable controls, horizontal chart scrolling and no page overflow.
- Route changes cancel review loads; decoding stays busy. Every practice callback keeps the originating route generation so an older upload cannot override a later page or practice.

## Frontend redesign verification

Branch: codex/frontend-anotify-redesign. Existing recording, upload, auth, review, playback, sentence practice and owner-scoped history contracts remain in place. No UI dependencies added. Upload input remains keyboard accessible; topic and login inputs have associated labels. Historical component tests pin their fixture week to avoid calendar-dependent failures.
