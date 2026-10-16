# Design

## Source of truth

Status: Active
Date: 2026-10-17
Product surfaces: invitation login, capture, processing, review, delivery analysis, transcript playback, sentence practice, personal history.
Evidence reviewed: current React components, CSS, API types, backend coaching and regression suites; user's October 17 requirements supersede the earlier Anotify-inspired glass/gradient theme.
Reference: Anotify informed the previous iteration only. Current layout uses a compact practice workspace and aligned report grid rather than a marketing page.

## Brand

elo is a focused English speaking practice tool. Professional, clear, encouraging and evidence-led. Use solid light surfaces with confident blue actions. Avoid dark themes, glass effects, decorative gradients, oversized promotional headings and redundant instructions.

## Product goals

- Make recording or uploading the obvious first action.
- Connect each coaching observation to a quote and replayable timestamp.
- Make transcript playback immediately legible, with one current sentence.
- Let people rehearse improvements in place and compare their own sessions.
- Preserve local-only camera analysis and personal session ownership.

Non-goals: live-event prompting, public rankings, fabricated improvement scores or additional onboarding steps.

Success signals: record/upload visible without navigating; aligned report panels at desktop widths; no page overflow at 390px; playback, seek and scrub update exactly one matching transcript sentence.

## Personas and jobs

Students and early-career speakers preparing English presentations or interviews. Record an answer, identify a delivery issue, replay the evidence, rehearse a clearer version and track personal progress. English is now the interface and generated feedback language.

## Information architecture

- Start: one centered capture panel; title, one instruction, optional camera preview, scenario, topic, primary record action and secondary upload/camera actions.
- Processing: short English status and stages.
- Review: scenario/title/date, four aligned metrics, full-width timeline, transcript and delivery analysis in equal columns, coaching panels below on a shared grid, fixed playback bar.
- History: owned sessions, metric trends, weekly crutch words and direct session links.
- Login: invitation form; authenticated navigation stays unavailable until auth succeeds.

## Design principles

Task before decoration. Clear shared left/right edges. Consistent panel padding and gutters. Transcript and delivery panels share their top and bottom edges; coaching uses paired grid rows rather than independent masonry columns. Evidence is never inferred from missing metrics. Keep interface instructions brief and actionable.

## Visual language

Color: solid cool off-white page, white panels, slate text, blue primary actions, restrained semantic teal/amber/rose. Exact tokens belong to frontend/src/styles.css. No gradients, translucent panel backgrounds or backdrop filters.
Typography: system sans for headings, body and controls; mono for timestamps and metrics. Consistent type scale; no remote font dependency.
Spacing: compact centered start panel; shared page container for all review sections, consistent grid gap and panel padding. White space separates tasks rather than filling the start screen with copy.
Shape: restrained rounded corners, fine solid borders, subtle optional shadows. Controls retain clear focus and selected states.
Motion: existing short Framer Motion transitions; reduced-motion preference respected. No decorative continuous movement outside active status indicators.
Imagery: a blue speech bubble with a white lowercase e; the elo wordmark uses slate. Master SVG and transparent PNG exports live in docs/assets/brand/. App logo and favicon reuse the same vector. No decorative illustrations.

## Components

RecordView owns capture and camera lifecycle. Camera preview appears above the form immediately after permission, stays visible during model loading, spans the panel and uses natural (unmirrored) orientation. It is not placed inside the microphone controls.
ReviewView owns audio playhead state and updates on timeupdate, seeking, seeked and slider changes. Once metadata loads, the playback duration comes from the audio rather than a legacy analysis duration, so the final seconds remain seekable.
TranscriptList selects the latest-starting sentence containing the playhead, using [start, end) intervals. Adjacent or overlapping timings never select two sentences. Silence outside sentence bounds selects none. Active rows expose aria-current and a solid contrasting background/left accent. Only the transcript's own scroll region follows playback; the page is not scrolled away from coaching.
AnalysisPanel exposes delivery evidence and tolerates legacy sessions missing prosody/chart series.
CoachReport keeps quote → explanation → suggested phrasing and in-place practice. SentencePractice provides original/example/rerecord tracks. HistoryView preserves owner-scoped history and nullable metrics.

## Accessibility

Target WCAG 2.1 AA. Visible keyboard focus; English labels and error/status text; associated input labels; radio semantics for scenario/metric selection; range input named Playback position. Active transcript state uses shape/background and aria-current, not color alone. Chart meaning also has labels/values. Controls remain operable at 390px. Reduced motion disables unnecessary travel and pulsing. No autoplay except explicit playback or rehearsal actions.

## Responsive behavior

Desktop: review workspace uses equal minmax(0, 1fr) columns; report section panels form aligned rows. Start is a single compact panel; camera is full-width and 16:9.
Mobile: workspace and coaching grids stack, metrics keep two columns, buttons wrap, topic and long quotes cannot expand the viewport. Playback slider can shrink. Transcript has a bounded scroll area with enough playback-bar clearance.

## Interaction states

Loading: auth, upload, processing, camera model and history use concise English messages.
Empty: no speech, no history or insufficient pitch/gaze evidence are explicit; absent metrics never become zero.
Error: recoverable upload/microphone/camera/TTS/history messages stay in context and offer existing retry actions.
Success: recording and rerecord completion are neutral and evidence-led.
Disabled: busy capture prevents route/submit races; camera toggle disables while model loads.
Slow network: transcript and rule feedback remain usable while detailed coaching is pending. Failure shows a clear fallback message.

## Content voice

English, concise and direct: Start recording, Upload audio, Enable camera, Practice again, Transcript, Delivery analysis, Next steps. Avoid exposing implementation details such as ASR model IDs in the main review header. Preserve user's spoken quotes and historical report content verbatim. Newly generated heuristic and LLM coaching is English. Both prompt layers specify English; generated Chinese feedback is rejected in favor of the existing English heuristic fallback. Verbatim quotes are exempt.

## Implementation constraints

React 18, TypeScript, Vite, Framer Motion, plain CSS. No new dependencies. Preserve APIs, auth/ownership, WAV upload conversion and local camera analysis. Legacy JSON names summary_zh/why_zh/fix_zh remain for compatibility; new values are English. Existing stored reports are not translated or rewritten automatically.
Sentence rerecordings remain browser-memory blobs, do not create formal sessions or history rows, and stop main playback before rehearsal. Original clips remain matched-word bounded clips with context. History gaps remain nullable and charts do not invent zeroes.

Testing: tests first for transcript boundary/overlap/silence, audio timeupdate/seeked/scrubbing, minimal start interface, camera placement/loading/cleanup and English coaching. Existing auth/navigation/rehearsal/history suites remain mandatory. Build includes TypeScript check. Verify desktop and phone layout and record any physical-device limits.

## Open questions

- [ ] Physical-device QA: verify camera natural orientation and microphone capture on Safari/Chrome; automated media mocks cover lifecycle and placement only.
- [ ] Historical report translation: old reports retain original language; any future migration needs an explicit translation policy rather than rewriting evidence during rendering.
