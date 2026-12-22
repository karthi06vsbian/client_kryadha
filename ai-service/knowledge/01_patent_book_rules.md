---
title: KRYADHA Digital Patent Book & IPR Rules
module_tag: patent_rules
access_role: INTERN
version_no: "1.0"
---

# KRYADHA Digital Patent Book & IPR Rules

Authoritative handbook for KRYADHA R&D LABS staff covering patent specification structure, abstract drafting rules, description standards, reference numerals, claims antecedent basis, legal patent agent handoff, and portal submission workflow.

## [P1] Required Patent Specification Sections

Every complete patent specification prepared at KRYADHA R&D LABS must contain the following eight structured sections in exact procedural order:

1. **Title of Invention**: Concise, technical, non-marketing title under 15 words.
2. **Field of the Invention**: 1–2 sentences precisely defining the technical domain.
3. **Background & Prior Art**: Existing technical solutions, documented limitations, and the specific technical problem solved.
4. **Summary of the Invention**: Core inventive concept, key technical advantages, and primary technical effect.
5. **Brief Description of Drawings**: Numbered figure list matching every schematic (`FIG. 1`, `FIG. 2`, ...).
6. **Detailed Description of Embodiments**: Step-by-step architecture, physical/software components, operating modes, and alternative variations.
7. **Claims**: Numbered claims starting with broad independent claim(s) followed by narrow dependent claims.
8. **Abstract**: Single paragraph (maximum ~150 words) summarizing the technical disclosure without legalistic fluff.

## Abstract Drafting Rules & Compliance Standards

Follow these strict rules when drafting or reviewing a patent abstract:

- **Single Paragraph & Word Limit**: Keep the abstract to one single paragraph of at most ~150 words (strict compliance ceiling).
- **Technical Clarity Only**: Summarize the core apparatus, system, or method and its primary technical effect; remove marketing adjectives and legalistic boilerplate ("said means whereby...").
- **Reference Numerals**: Include primary reference numerals in parentheses where helpful to align with the principal drawing figure (e.g., `controller (104)`).
- **Title Alignment**: Echo the technical terminology used in the Title of Invention and Independent Claim 1.
- **Standard Abstract Checklist**:
  1. Confirm <= 150 words in a single paragraph.
  2. Verify no speculative claims, pricing, or promotional language.
  3. Confirm zero `TBD`, `TODO`, or `[insert]` placeholders.
  4. Verify key reference numerals match `FIG. 1` and the Detailed Description.

## [P2] Reference Numerals & Figures Consistency

- Assign a unique, consistent reference numeral to every component introduced in the drawings (for example, `sensor module (102)`, `controller (104)`).
- Never reuse the same reference numeral for two distinct structural or functional components.
- Never cite a reference numeral in the `Claims` or `Detailed Description` that is missing from the drawings or `Brief Description of Drawings`.
- Ensure CAD/block diagrams are clean, monochrome-readable, and free of unlabelled blocks before legal handoff.

## [P3] Claims & Antecedent Basis Rules

- **Antecedent Basis**: Introduce each technical element with an indefinite article first (`a sensor`, `an optical emitter`), then refer back to it consistently using a definite article (`the sensor`, `said optical emitter`).
- **Avoid Vague Relative Terms**: Do not use unbounded relative words (`fast`, `small`, `optimal`, `efficient`) unless anchored by measurable ranges, thresholds, or structural relationships.
- **Claim Hierarchy**: Start with broad independent claim(s) capturing the minimum essential inventive architecture, followed by numbered dependent claims that cite a specific preceding claim number and add concrete technical limitations.

## [P4] Description Drafting Rules & Reproducibility

- **Reproducibility Standard**: Include measurable parameters, operating ranges, materials, signal flows, or algorithm steps so a person skilled in the art can reproduce the embodiment without undue experimentation.
- **Alternative Embodiments**: Explicitly document fallback and alternative implementations (for example, wired vs. wireless telemetry, optical vs. capacitive sensing, solar vs. grid power) to broaden protective scope.
- **Hardware-Software Boundaries**: Clearly distinguish physical hardware subsystems, embedded firmware control loops, and AI/ML inference modules.

## [P5] Confidentiality, IP & Draft Hygiene

- Never include raw API keys, passwords, private tokens, internal database credentials, or unredacted customer PII in patent drafts or attachments.
- Strip all `TBD`, `TODO`, `[insert]`, and placeholder text prior to submission or external attorney review.
- Keep pre-filing technical disclosures strictly inside the internal portal and authorized task workspaces to prevent premature public disclosure.

## Legal Patent Agent & Pre-Submission Handoff Checklist

Before transmitting any invention file to KRYADHA's external legal patent agent or filing via the Indian Patent Office (IPO) / PCT workflow, complete every step in order:

1. **Invention Disclosure & Prior-Art Packet**: Confirm problem statement, prior-art comparison notes, and inventor list (verified full legal names and order).
2. **Complete Specification Draft**: Verify all 8 `[P1]` sections are complete, `[P4]` reproducibility parameters are included, and `[P5]` hygiene check has zero placeholders or secrets.
3. **Formal Drawings & Reference Numerals**: Attach numbered `FIG. 1..N` CAD/architecture drawings and verify 100% numeral consistency per `[P2]`.
4. **Claims & Abstract Sign-Off**: Validate `[P3]` antecedent basis across all independent/dependent claims and confirm `<= 150 words` single-paragraph Abstract.
5. **Statutory Forms & Ownership Readiness**: Prepare statutory applicant/inventor details, assignment/authorization confirmations, and filing method (`Provisional`, `Complete Specification`, or `PCT`).
6. **Founder / CIO Final Sign-Off**: Obtain internal approval from the Founder & CIO (IPR Specialist) before external transmission to the legal patent agent.

## [P6] Internal Portal Patent Workflow

- **Saving Drafts**: Use **Save** (or wait for the 20-second task workspace autosave / 600 ms personal workspace autosave) before leaving an active draft; **Download Word** exports a `.docx` copy.
- **Submission Lock**: Clicking **Submit work** moves the task to **Under Review** at `100%` progress and locks editing until a supervisor approves or requests revision.
- **Review & Revision**: Assignees cannot approve their own work. **Revision Required** unlocks the task at `85%` progress and increments the rework count; **Approval** marks the task **Completed** and awards performance credits.
