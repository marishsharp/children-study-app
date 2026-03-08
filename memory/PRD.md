# Smart Study Companion – PRD Snapshot

## Problem Statement
Students (10–18) often fail to complete syllabus on time, struggle with daily planning, lose focus, and miss revision cycles. This app provides an AI-assisted end-to-end workflow for planning, focused study, progress tracking, and parent visibility.

## Architecture
- **Mobile Frontend:** Expo React Native (single-screen multi-tab UX for Home, Plan, Focus, Progress, Parent)
- **Backend:** FastAPI (`/api` routes) on port `8001`
- **Database:** MongoDB (collections: `users`, `subjects`, `chapters`, `tasks`, `habits`, `focus_sessions`)
- **AI:** Google Gemini via `GEMINI_API_KEY` and `gemini-1.5-flash`
  - Chapter difficulty estimation
  - Concept explanation for child-friendly learning
  - Schedule + revision intelligence

## What’s Implemented (Working Prototype)
1. **Onboarding**
   - Student profile creation with grade + optional parent name

2. **Syllabus Setup**
   - Add subjects with exam date
   - Add chapters with unit count

3. **AI Study Planner**
   - Auto-generates 14-day tasks from chapters and daily minutes
   - Prioritizes by exam urgency and chapter difficulty

4. **Task + Progress Engine**
   - Daily tasks listing
   - Mark complete updates chapter progress, points, streaks

5. **Pomodoro Focus Session**
   - 25-min timer with start/pause/reset
   - Save session to update total focus minutes + rewards

6. **Habit Tracker**
   - Add habits
   - Toggle daily completion

7. **AI Revision Scheduler (Spaced Repetition)**
   - Generates revision tasks at day 1/3/7 windows after completion

8. **AI Concept Explainer**
   - Simplified explanation + key points + memory tip + quick quiz

9. **Gamification**
   - Points, streaks, badges (`Starter Scholar`, `Planner Pro`, `Streak Star`, `Focus Finisher`)

10. **Dashboards**
   - Student progress view (overall + subject + weekly trends)
   - Parent read-only dashboard (completion, streak, weak subjects, habits)

11. **System Explanation Endpoint**
   - `/api/system/architecture` for competition/demo explanation clarity

## QA / Validation Status
- Backend regression tests: **10/10 pass** (`pytest /app/backend/tests/`)
- Frontend preview validated with screenshot automation:
  - onboarding
  - tab switching
  - planning form interactions
  - focus screen rendering
- UX bug fixed: backend error text now shown in friendly format (not raw JSON)

## Backlog

### P0 (Must do next)
- Add persistent auth/session on device (currently profile is created per onboarding run)
- Integrate push reminders for planned tasks and revisions
- Add chapter-level “weakness score” trend chart over time

### P1 (Should do)
- Multi-screen navigation refactor (separate routed screens instead of single file tabs)
- Parent weekly digest summary card and downloadable report
- Improved AI habit coaching (daily personalized nudges)

### P2 (Nice to have)
- Avatar customization and richer reward store
- Offline-first sync queue for low-connectivity usage
- Subject-specific study templates by grade level
