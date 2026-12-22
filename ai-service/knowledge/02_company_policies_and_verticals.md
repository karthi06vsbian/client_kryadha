---
title: KRYADHA Company Policies, Verticals & Operations
module_tag: company_policy
access_role: INTERN
version_no: "1.0"
---

# KRYADHA R&D LABS — Company Policies, Verticals & Operations

Official organizational profile, 8-stage R&D pipeline, six core service pillars, confidentiality/compliance rules, and portal operational procedures.

## Organization Profile & Core Leadership

- **Organisation**: KRYADHA R&D LABS
- **Registered Location**: Kalakkad, Seevalaperi, Tamil Nadu 627501, India
- **Official Contact**: +91 7550340293 | `linkedin.com/company/kryadha-r&d-lab/`
- **Core Leadership Team (7)**:
  - **Muthu Kannan L** — Founder & Chief Innovation Officer (CIO), R&D Specialist, IPR Specialist
  - **Dharma Prakash R** — Chief Executive Officer (CEO)
  - **Rajun T K** — Chief Operating Officer (COO)
  - **Bretlin A** — Chief Technology Officer (CTO) & Web Develop Lead
  - **Karthikeyan A** — Managing Director (MD)
  - **Nashath Nisa A** — Chief Strategy Officer (CSO)
  - **Vibin R [FX]** — Chief Information Administrative

## 8-Stage Industrial R&D Pipeline

KRYADHA executes every R&D engagement across an end-to-end 8-stage industrial pipeline:

1. **01 IDEA (Discovery)**: Client concept discovery, problem definition & strategic vision alignment.
2. **02 RESEARCH (Feasibility)**: Prior-art landscaping, technical feasibility & architecture selection.
3. **03 DEVELOPMENT (Engineering)**: Multi-layer PCB layout, embedded firmware coding & full-stack AI integration.
4. **04 PROTOTYPE (Fabrication)**: Physical hardware fabrication, mechanical enclosures & bench testing.
5. **05 EXECUTION (Deployment)**: System validation, ruggedized field deployment & project handover.
6. **06 PATENT SUPPORT (IPR & PCT — Core Edge)**: Security support of innovation — utility patent claims, CAD disclosures & IPO/PCT protection.
7. **07 INDUSTRIAL STRATEGY (B2B Roadmap)**: Industrial scaling architecture, regulatory standards alignment & manufacturing strategy.
8. **08 INDUSTRIAL COMMERCIALIZATION (Market Scale)**: Industrial tie-ups, technology transfer licensing, B2B deployment & commercial launch.

## Core Company Verticals & Strategic Domains

### Six Core Pillars (What We Do)
1. **Idea Analysis** (`Discovery`): Concept audit and architecture framing around client functional requirements and industrial outcomes.
2. **Research & Development** (`R&D Core`): Deep technical research, prior-art study, and hardware/AI methodology selection.
3. **Innovative Process** (`Engineering`): Upgrading concepts into industrial-standard multi-layer PCBs, embedded systems, and Industrial AI.
4. **Patent Support** (`IPR & PCT`): Security support of innovation — complete technical disclosures, invention claims, formal CAD drawings, and IPR/PCT coordination.
5. **Industrial Strategy** (`Strategy`): Industrial deployment blueprints, DFM standards, regulatory compliance, and market positioning.
6. **Industrial Tie-Up & Commercialization** (`Commercialization`): Bridging protected prototypes with B2B partners via technology transfer and commercial launch.

### Strategic Domains & Technology Capabilities
- **Strategic Domains**: Research & Development, IPR Strategy, Patent Strategy, Industrial Strategy, Industrial Commercialization, Industrial AI, Deployment.
- **Core Tech Stack**: Artificial Intelligence, Machine Learning, Deep Learning, Generative AI, Data Science, Computer Vision, NLP, Internet of Things (IoT), Robotics, Embedded Systems, Web & Mobile Applications, Cloud Technologies, Automation, Cybersecurity, Hardware Prototyping, Mechanical Prototyping, Edge Computing, Signal Processing, Multi-Layer PCB Design.

## Internal Portal Roles, RBAC & Accountability

The internal portal enforces strict role and team/project scope isolation:

- **ADMIN (`/admin`)**: Manages members, teams, pending self-registrations, credentials, role permission ceilings, client access, meetings, settings, read-only employee workspace inspection, and audit logs.
- **FOUNDER (`/founder`)**: Organization-wide project planning, team assignment, supervision corrections, submission reviews, and performance awards.
- **CHIEF (`/chief`)**: Assigned teams, task allocation, corrections, reviews, work, and recognition.
- **TEAM_LEADER (`/leader`)**: Team-scoped task assignments, own deliverables, and eligible submission reviews.
- **WORKER (`/workspace`)**: Assigned tasks, personal draft workspace, progress updates, attachments, submission, and revisions.
- **CLIENT (`/client/login`)**: Isolated access strictly to shared projects, status summaries, assigned team roster, messages, clarifications, documents, and confirmed meetings.

### Compliance & Security Rules
- Staff accounts require Admin verification/approval and temporary password rotation on first sign-in.
- Opening an employee's read-only personal workspace as Admin is audited.
- Portal code editors do not execute code; keep code execution outside the portal.
- Schedule reminders in the portal operate in Indian Standard Time (IST).
- Never commit secrets, passwords, or private tokens, and never send credentials through public channels.

## File Storage, Google Drive Sync & Certificate Verification

- **Upload Limits**: Maximum upload size is `12 MiB` per file.
- **Google Drive Sync**: New uploads queue in MySQL and sync to company Google Drive (`drive.file` scope) with SHA-256 verification. Website downloads for synced items expire after `168 hours` (live drafts, task attachments, and Drive originals are excluded from that cleanup).
- **Certificate Verification**: Public verification of issued award/completion certificates uses `GET /api/certificates/verify/:code`, returning validity, revocation status, award title, verification code, issue date, recipient name, and project name without exposing private user PII.

## Continuous Maintenance & Knowledge Hygiene Cadence

- **Weekly Cadence (Live Operations Sync)**: Update ongoing patent prosecution stages, newly onboarded clients, documented client outcomes, and active project milestones.
- **Monthly Cadence (Memberships & R&D Indexing)**: Review membership analytics logs and index new R&D project domain specifications and architecture notes.
- **Quarterly Cadence (IPR & Policy Audit)**: Audit Patent Book rules, legal patent agent checklists, and internal policies; mark superseded knowledge chunks `is_active = false` and re-index updates.
