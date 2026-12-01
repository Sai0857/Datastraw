# DataStraw Workforce — Smart Roster Management System

![Node.js](https://img.shields.io/badge/Node.js-20%2B-16A34A?style=flat-square&logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-2563EB?style=flat-square&logo=react&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-172554?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-06B6D4?style=flat-square&logo=prisma&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-64748B?style=flat-square)

> Enterprise workforce scheduling, multi-brand resource allocation, conflict detection, and Gemini-grounded operational intelligence.

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Problem Statement](#2-problem-statement)
- [3. Main Features](#3-main-features)
- [4. Technology Stack](#4-technology-stack)
- [5. System Architecture](#5-system-architecture)
- [6. Database Schema](#6-database-schema)
- [7. Scheduling Algorithm Explanation](#7-scheduling-algorithm-explanation)
- [8. Conflict Detection Explanation](#8-conflict-detection-explanation)
- [9. AI Assistant Explanation](#9-ai-assistant-explanation)
- [10. Installation Instructions](#10-installation-instructions)
- [11. Environment Setup](#11-environment-setup)
- [12. Database Setup](#12-database-setup)
- [13. Development Commands](#13-development-commands)
- [14. API Documentation](#14-api-documentation)
- [15. Deployment Instructions](#15-deployment-instructions)
- [16. Visual Walkthrough & Interface Modules](#16-visual-walkthrough--interface-modules)
- [17. Known Limitations](#17-known-limitations)
- [18. Future Improvements](#18-future-improvements)
- [Architectural Reasoning Q&A](#architectural-reasoning-qa)
- [3–5 Minute Demonstration Workflow](#35-minute-demonstration-workflow)

---

## 1. Project Overview

**DataStraw Workforce** is a full-stack enterprise workforce operations and deterministic roster scheduling platform built for multi-brand operations teams. It manages employees, operational pods, client brands, process queues, independent working calendars, employee availability, leave impact evaluation, deterministic monthly roster generation, 14-type conflict detection, dynamic backup recommendations, versioned multi-stage approvals, executive analytics, CSV/Excel/PDF exports, and Gemini-powered operational guidance.

---

## 2. Problem Statement

Operations companies managing multiple D2C/enterprise brands face complex scheduling constraints that generic calendar tools cannot solve:
- **80/20 Brand Staffing Asymmetry**: Most brands rely on a single dedicated primary specialist, while flagship accounts use 2–3 specialists across shared or distinct queues.
- **Divergent Operating Calendars**: A brand may run 365 days on Customer Support (`CS`) while its logistics queue (`NDR`) observes Sundays and public holidays off—and individual employees follow their own personal weekly-off patterns.
- **Hidden Coverage Cascades**: Approving a leave or marking a specialist unavailable without evaluating downstream brand/process coverage creates silent SLA failures.
- **Unregulated Manual Edits**: Overwriting published rosters without revalidation or approval audit trails causes compliance and payroll discrepancies.

DataStraw Workforce solves this by pairing a **deterministic constraint-based JavaScript scheduling engine** with a normalized **PostgreSQL + Prisma** schema, strict backend RBAC, and grounded AI assistance.

---

## 3. Main Features

- **Role-Based Access Control (5 Roles)**: Super Admin, Operations Manager, Pod Lead, Team Leader, and Employee enforced on both Express middleware and React routes.
- **Workforce & Org Modeling**: 38+ seeded employees, 4 operational pods, 10 client brands (8 single-resource + 2 multi-resource), 8 operational processes, 8 skills, 4 shift windows, and a flexible Employee × Brand × Process allocation matrix.
- **Independent Calendars & Holidays**: Brand calendars, per-process calendars (`OPERATE_365`, `DAILY_EXCEPT_HOLIDAYS`, `SUNDAYS_AND_HOLIDAYS_OFF`, `CUSTOM_DAYS`), date-specific `CoverageRule` surge/emergency overrides, and Public/Regional/Client-Specific holidays.
- **Coverage-Aware Leave & Availability Engine**: Live impact calculation before leave approval; blocks unacknowledged approvals that create brand/process coverage gaps.
- **Deterministic Monthly Roster Engine**: Priority-ordered constraint solver with eligibility scoring, workload fairness balancing, and backtracking swap resolution. Never hides hard constraint failures.
- **Conflict Center (14 Conflict Types)**: Automated detection and guided resolution (`ASSIGN_BACKUP`, `REASSIGN_EMPLOYEE`, `CHANGE_WEEKLY_OFF`, `REQUEST_MANAGER_REVIEW`, and policy-gated `IGNORE` for soft warnings only) with immediate full-schedule revalidation.
- **Dynamic Unavailability & Roster Versioning**: Impact simulator, deterministic backup scoring (`0–100`), partial regeneration, version snapshots, before/after comparison, and rollback (while protecting `PUBLISHED` rosters behind an authorized revision workflow).
- **Multi-Stage Approval Center**: `DRAFT` → `PENDING_POD_LEAD_REVIEW` → `PENDING_OPS_MANAGER_APPROVAL` → `APPROVED` → `PUBLISHED` with hard-constraint gate blocking.
- **Executive Dashboard & Reports**: 10 KPIs, 10 real Recharts charts, Brand × Date coverage heatmap, workload indicators, and 11 downloadable reports in JSON, CSV, Excel (`.xlsx`), and PDF (`.pdf`).
- **DataStraw AI Workforce Assistant**: Uses Google Gemini (`@google/genai`) strictly grounded in live PostgreSQL queries and deterministic backup scores, with a zero-key local deterministic fallback mode.
- **Governance & Notifications**: In-app notifications, optional Nodemailer SMTP alerts, rate limiting, and immutable before/after audit logs.

---

## 4. Technology Stack

- **Frontend**: React 18, Vite, Tailwind CSS (Light & Dark modes), React Router DOM, Axios, Recharts, Lucide React, React Hook Form, Zod, Framer Motion, Day.js.
- **Backend**: Node.js (ESM), Express.js, JWT, bcryptjs, Zod, Helmet, CORS, Express Rate Limit, Multer, Nodemailer, ExcelJS, PDFKit, `@google/genai`.
- **Database**: PostgreSQL + Prisma ORM (v6).
- **Testing**: Node.js built-in test runner (`node --test`) + Supertest against real PostgreSQL.

---

## 5. System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    React + Vite Frontend (Vercel)                       │
│  AppShell (19 Views) · Recharts Analytics · Interactive 38x31 Grid      │
└──────────────────────────────┬──────────────────────────────────────────┘
                               │ HTTPS / REST JSON + JWT Bearer
┌──────────────────────────────▼──────────────────────────────────────────┐
│                 Express.js API & Services (Render)                      │
│  Auth/RBAC · Zod Validators · Scheduling Engine · Conflict Detector     │
│  Backup Recommender · Calendar Service · Report Exporters · Gemini AI   │
└──────────────┬──────────────────────────────────────┬───────────────────┘
               │ Prisma ORM                           │ @google/genai
┌──────────────▼──────────────────┐      ┌────────────▼───────────────────┐
│   PostgreSQL (Neon / Supabase   │      │    Google Gemini API           │
│   or local embedded-postgres)   │      │    (Server-side API Key)       │
└─────────────────────────────────┘      └────────────────────────────────┘
```

---

## 6. Database Schema

25 normalized relational models defined in `backend/prisma/schema.prisma`:
- **Identity & Org**: `User`, `Pod`, `Employee`, `Shift`, `Skill`, `EmployeeSkill`, `Process`, `ProcessRequiredSkill`, `EmployeeQualifiedProcess`
- **Brands & Allocations**: `Brand`, `BrandProcess`, `EmployeeAssignment`
- **Calendars & Availability**: `CoverageRule`, `Holiday`, `WeeklyOffRule`, `EmployeePreference`, `EmployeeAvailability`, `LeaveRequest`
- **Rosters & Governance**: `Roster`, `RosterVersion`, `RosterAssignment`, `RosterConflict`, `RosterApproval`, `Notification`, `AuditLog`, `AiConversation`, `AiMessage`

---

## 7. Scheduling Algorithm Explanation

Implemented in `backend/src/services/schedulingEngine.js`:
1. **Calendar Precomputation**: Evaluates every `(brand, process, date)` via `evaluateBrandProcessDayOperating` and every `(employee, date)` via `evaluateEmployeeDayCalendar` independently.
2. **Demand Prioritization (CSP Most-Constrained First)**: Sorts daily demands by Brand Priority (`CRITICAL` → `LOW`), Single-Resource urgency, and scarcity of mapped specialists.
3. **Hard Constraint Filtering**: Enforces active status, absence/leave exclusion, personal weekly-off respect, process certification, non-overlapping shifts (`doShiftsOverlap`), max simultaneous brand limits, and <=100% daily allocation capacity.
4. **Deterministic Candidate Scoring**: Ranks eligible candidates using Primary assignment weight (`+120`), designated Backup (`+75`), Same-Pod floater (`+30`), Shift match (`+25`), minus monthly workload (`-4 * workedDays`) and consecutive streak penalties (`-9 * streak`).
5. **Backtracking Swap Pass**: If a high-priority or single-resource brand lacks free candidates because its specialist was consumed by another brand with idle alternatives, the solver swaps assignments to eliminate avoidable coverage gaps.
6. **Validation Gate**: Feeds the full assignment set into `validateRosterSchedule` and saves v1 snapshot + exact conflict records without hiding unmet constraints.

---

## 8. Conflict Detection Explanation

Implemented in `backend/src/services/conflictDetectionService.js`, detecting 14 distinct conflict types:
- `BRAND_COVERAGE_GAP`, `PROCESS_COVERAGE_GAP`, `INSUFFICIENT_STAFFING`
- `EMPLOYEE_DOUBLE_BOOKING`, `OVERLAPPING_SHIFTS`, `CROSS_BRAND_CONFLICT`
- `LEAVE_SCHEDULE_CONFLICT`, `WEEKLY_OFF_VIOLATION`, `PUBLIC_HOLIDAY_VIOLATION`
- `UNQUALIFIED_ASSIGNMENT`, `EXCESSIVE_WORKLOAD`, `CASCADING_COVERAGE_GAP`
- `PREFERENCE_VIOLATION` (soft), `INVALID_MANUAL_EDIT`

Every manual edit, dynamic reassignment, rollback, or conflict resolution triggers `validateRosterSchedule` again so stale metrics never persist.

---

## 9. AI Assistant Explanation

Implemented in `backend/src/services/aiAssistantService.js`:
- Queries verified live metrics from PostgreSQL (top workloads, Sunday coverage gaps, open conflicts, pending leaves, roster version history, and live deterministic backup scores for referenced `EMPxxx` IDs).
- Passes that verified JSON context to Google Gemini (`@google/genai` using `gemini-3.8-flash`) with strict system guardrails prohibiting invented names or stats.
- When `GEMINI_API_KEY` is unset (e.g., local evaluation), seamlessly runs a grounded local deterministic intelligence engine so every prompt still works accurately and transparently indicates its execution mode.

---

## 10. Installation Instructions

Prerequisites: **Node.js 20+** and **npm 10+**. (Local PostgreSQL is included automatically via `embedded-postgres` dev runner, or point `DATABASE_URL` to Neon/Supabase/local Postgres.)

```bash
git clone <your-repo-url>
cd Datastraw
npm run install:all
```

---

## 11. Environment Setup

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`:

- `backend/.env`:
  - `DATABASE_URL`: PostgreSQL connection string
  - `JWT_SECRET`: 32+ character signing secret
  - `GEMINI_API_KEY`: Optional server-side Google Gemini API key
  - `SMTP_*`: Optional Nodemailer SMTP credentials (falls back to safe in-app/console logging)
- `frontend/.env`:
  - `VITE_API_URL=http://localhost:5000/api`

---

## 12. Database Setup

### Using Included Local PostgreSQL (`embedded-postgres`)
```bash
cd backend
npm run db:generate
npm run db:local          # Terminal 1: keeps local PostgreSQL running on 127.0.0.1:5432
```
In another terminal:
```bash
cd backend
npx prisma migrate deploy
npm run db:seed
```

*(Or run `npm --prefix backend run db:seed:local` to auto-start Postgres, seed 38 employees / 10 brands / 4 pods / 2 rosters, and stop cleanly.)*

---

## 13. Development Commands

```bash
# Terminal 1: Start local PostgreSQL (skip if using external Postgres/Neon)
npm run db:local

# Terminal 2: Start Express Backend (http://127.0.0.1:5000)
npm run dev:backend

# Terminal 3: Start React + Vite Frontend (http://localhost:5173)
npm run dev:frontend

# Run all automated backend integration & scheduling scenario tests (auto-manages local Postgres)
npm --prefix backend run test:local

# Production Frontend Build check
npm run build:frontend
```

### Demo Credentials
| Role | Email | Password |
| :--- | :--- | :--- |
| Super Admin | `admin@datastraw.com` | `Admin@123` |
| Operations Manager | `ops.manager@datastraw.com` | `Manager@123` |
| Pod Lead (Pod Alpha) | `pod.alpha@datastraw.com` | `PodLead@123` |
| Team Leader | `team.lead@datastraw.com` | `TeamLead@123` |
| Employee (`EMP005`) | `employee@datastraw.com` | `Employee@123` |

---

## 14. API Documentation

Base URL: `/api` (All endpoints except `/health`, `/`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password` require `Authorization: Bearer <token>`).

- **Auth (`/api/auth`)**: `POST /login`, `POST /logout`, `GET /me`, `PUT /profile`, `PUT /change-password`, `POST /forgot-password`, `POST /reset-password`, `GET /users`, `PATCH /users/:id`
- **Dashboard & Search**: `GET /dashboard/overview`, `GET /analytics/summary`, `GET /search?q=`
- **Employees (`/api/employees`)**: `GET /`, `GET /:id`, `GET /:id/workload`, `POST /`, `PUT /:id`, `POST /:id/photo`, `PATCH /:id/deactivate`, `DELETE /:id`
- **Brands (`/api/brands`)**: `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `PUT /:id/processes`, `PATCH /:id/deactivate`
- **Processes & Shifts**: `GET/POST/PUT /api/processes`, `GET /api/processes/skills`, `GET/POST/PUT /api/shifts`
- **Pods & Assignments**: `GET/POST/PUT /api/pods`, `GET/POST/PUT/DELETE /api/assignments`
- **Calendars & Leaves**: `GET/POST/PUT/DELETE /api/holidays`, `GET/POST/PUT /api/weekly-offs`, `GET/POST/PUT/DELETE /api/coverage`, `GET /api/coverage/preview`, `GET /api/availability`, `PUT /api/availability/entry`, `PUT /api/availability/bulk`, `PUT /api/availability/preferences`, `GET/POST /api/leaves`, `GET /api/leaves/impact-preview`, `PATCH /api/leaves/:id/decision`
- **Rosters**: `GET /api/rosters`, `GET /api/rosters/:id`, `POST /api/rosters/generate`, `POST /api/rosters/:id/revalidate`, `PUT /api/rosters/:id/cells`, `POST /api/rosters/:id/backup-recommendations`, `POST /api/rosters/:id/unavailability-impact`, `POST /api/rosters/:id/apply-dynamic-reassignment`, `POST /api/rosters/:id/partial-regenerate`, `GET /api/rosters/:id/versions`, `POST /api/rosters/:id/rollback`
- **Conflicts & Approvals**: `GET /api/roster-conflicts`, `GET /api/roster-conflicts/:id/suggestions`, `POST /api/roster-conflicts/:id/resolve`, `GET /api/roster-approvals`, `POST /api/roster-approvals/:rosterId/action`
- **Reports, AI & Governance**: `GET /api/reports?type=...&format=json|csv|xlsx|pdf`, `GET /api/ai/conversations`, `POST /api/ai/chat`, `DELETE /api/ai/conversations/:id`, `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`, `GET /api/audit-logs`

---

## 15. Deployment Instructions

1. **PostgreSQL (Neon or Supabase)**: Provision a managed PostgreSQL database and copy the pooled/direct `DATABASE_URL`.
2. **Backend (Render)**:
   - Connect GitHub repository using the included `render.yaml` Blueprint (rootDir: `backend`).
   - Set `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL` (your Vercel URL), and optional `GEMINI_API_KEY` & `SMTP_*`.
   - Build command runs `npm install && npx prisma generate && npx prisma migrate deploy`.
   - Seed initial sample data once via Render Shell: `npm run db:seed`.
3. **Frontend (Vercel)**:
   - Import the repository in Vercel with Root Directory set to `frontend` (Framework Preset: Vite).
   - Set `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
   - `frontend/vercel.json` handles React Router SPA fallback rewrites automatically.

---

## 16. Visual Walkthrough & Interface Modules

- **Executive Dashboard**: 10 live KPI cards, 10 interactive Recharts visualizations, Brand × Date coverage heatmap, and capacity utilization cards.
- **Interactive Roster Grid**: Sticky 38+ employee × 31-day matrix supporting Company, Pod, Brand, Process, and Employee perspectives plus Monthly/Weekly/Daily/Table views and color-coded status badges.
- **Conflict Center & Dynamic Simulator**: Side-by-side impact evaluator with deterministic suitability scores (`0–100`) and live schedule revalidation.

---

## 17. Known Limitations

- Single-shift-per-process-per-brand model per day (multi-shift splits on the exact same brand+process require separate process entries or coverage rules).
- When `GEMINI_API_KEY` is omitted, the AI Assistant transparently runs in deterministic local analytical mode rather than calling the external Gemini LLM.
- Email alerts log safely to the console when SMTP credentials are omitted.

---

## 18. Future Improvements

- Predictive volume forecasting and ML-based shrinkage modeling.
- Multi-tenant organization isolation and SSO/SAML integration.
- Two-way Google Calendar / Microsoft Teams / Slack webhook integrations.
- Automated recurring monthly draft generation via background cron jobs.

---

## Architectural Reasoning Q&A

1. **How did you model employees, brands, processes, pods, and their relationships?**
   Normalized relational schema in PostgreSQL using Prisma with explicit join tables (`EmployeeSkill`, `EmployeeQualifiedProcess`, `BrandProcess`, `EmployeeAssignment`). Pods group employees and brands (`Pod -> Employee`, `Pod -> Brand`), while `EmployeeAssignment` links `(employeeId, brandId, processId, shiftId)` with `allocationPercent`, `isPrimary`, and active date ranges—supporting both 1-to-1 dedicated specialists and cross-brand/shared-process allocations without comma-separated fields.

2. **How does the system generate a roster and determine whether it satisfies the required constraints?**
   The deterministic solver evaluates independent brand/process operating rules and employee personal calendars for every day of the month, prioritizes constrained/critical demands, scores eligible candidates by assignment tier, shift compatibility, and monthly workload fairness, and applies backtracking swaps for single-resource bottlenecks. Afterward, `validateRosterSchedule` checks all 14 hard and soft constraint rules; only if `hardConflictCount === 0` is `hardConstraintPassed` set to `true`.

3. **How did you handle single-resource brands and brands with multiple employees?**
   Brands carry `isSingleResource` and per-process `BrandProcess` configurations. Eight seeded brands have 1 primary specialist plus optional pod backups (`isPrimary: false`), while `BRD-009` (Apex Electronics) and `BRD-010` (Meridian Apparel) allocate 3 specialists across shared and distinct queues (`CS`, `ACC`, `NDR`, `ESC`, `RET`, `ORD`, `QA`). The solver prioritizes single-resource accounts early on each day so multi-brand floaters aren't prematurely consumed by multi-staffed queues.

4. **What happens when an employee managing all processes for a brand becomes unavailable?**
   When marked unavailable or approved for leave, `evaluateLeaveCoverageImpact` / `analyzeEmployeeUnavailabilityImpact` identifies every affected `(brand, process, date)` slot, checks remaining mapped specialists, scores cross-trained pod backups (`recommendBackupsForSlot`), and surfaces alternatives with workload impact. If no replacement is applied, `validateRosterSchedule` immediately logs `BRAND_COVERAGE_GAP` / `PROCESS_COVERAGE_GAP` conflicts and blocks roster approval/publication.

5. **How does the system handle conflicting requirements or insufficient staffing?**
   Hard constraints are never silently broken. If minimum staffing exceeds available qualified capacity (or overlaps shifts/leaves), the solver schedules only valid shifts, leaves the shortfall unfilled, persists explicit `CRITICAL`/`HIGH` `RosterConflict` entries explaining the deficit, sets `hardConstraintPassed = false`, and returns `409 HARD_CONFLICTS_UNRESOLVED` if anyone attempts to approve or publish.

6. **Which processes are automated and which remain under human control?**
   Automated: monthly draft generation, calendar/holiday evaluation, conflict detection, leave coverage impact analysis, backup candidate scoring, version diffing, and AI summarization. Human-controlled: employee/brand configuration, conflict resolution choices, leave override approvals, manual roster overrides, Pod Lead review, Operations Manager approval, and final publication.

7. **How would you scale the solution if the team and brand count doubled?**
   The database already uses composite indexes on `(rosterId, date)`, `(rosterId, employeeId, date)`, and `(brandId, processId, isActive)` plus paginated endpoints. At 2x–5x scale, we would shard roster generation per Pod asynchronously via a job queue (BullMQ/Redis), cache read-heavy dashboard aggregations, and partition `RosterAssignment` by `(year, month)`.

8. **What would you improve with one additional week?**
   Add drag-and-drop cell reassignment in the monthly roster grid, Playwright end-to-end browser tests, a scheduled cron worker for automated draft generation and digest emails, and interactive what-if simulation comparing two candidate rosters side-by-side before saving.

---

## 3–5 Minute Demonstration Workflow

1. **Login**: Open `/login`, sign in as Operations Manager (`ops.manager@datastraw.com` / `Manager@123`).
2. **Executive Dashboard**: Review the 10 live KPIs, 10 Recharts analytics, and the December 2026 Brand Coverage Heatmap.
3. **Employees & Brands**: Open `/employees` (38 employees) and `/brands/id` for `Apex Electronics` (show Sunday-on `CS` vs Sunday-off `NDR` process calendars) and `Velora Luxe` (365-day single-resource).
4. **Monthly Roster Generation**: Open `/roster`, review the 38×31 December grid across Company/Pod/Brand/Process perspectives, or click **Generate Roster** for a new month.
5. **Availability Change & Conflict Detection**: Click **Simulate Unavailability** on `EMP005` (Velora Luxe) for Dec 10–11 without selecting a backup -> watch `BRAND_COVERAGE_GAP` trigger immediately in Conflict Center (`/conflicts`).
6. **Backup Recommendation & Revalidation**: Open the conflict in `/conflicts`, pick the top-scored eligible backup (`EMP003` or Pod Alpha floater), click **Apply & Revalidate** -> hard conflicts drop to 0 and version increments.
7. **AI Workforce Assistant**: Open `/ai-assistant`, ask *"Find backup employees for employee EMP005"* and *"Which processes have the highest staffing risk?"* to see verified PostgreSQL-backed responses.
8. **Approval, Publication & Exports**: Open `/approvals`, step through Submit -> Pod Sign-Off -> Approve -> Publish, then export Excel/PDF from `/reports`.
