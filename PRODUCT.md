# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary user (confirmed): students and early-career graduates starting from a degree or branch (for example Computer Science & Engineering or Civil) who need to turn that background into a career direction. They use OneEdu to choose a specialization, understand the roles it opens, build the required skills and courses, and apply for jobs from one workspace.

The admin console supports catalogue discovery review and catalogue/user/feedback management, but no separate admin persona has been confirmed as a primary audience.

## Product Purpose

OneEdu connects a learner's branch to specializations, roles, skills, courses and certifications, and real job openings in one workspace, so the path from classroom to career can be followed rather than improvised.

Success means a learner can choose a direction, close skill gaps through resources tied to a target role, and track job applications through to an outcome.

## Positioning

A branch-first career map, not a generic job board: learners start from their degree branch, move through specializations to concrete roles, and see which skills, courses and certifications support each role. The product is grounded in a real catalogue, keeps progress recorded by the learner, and avoids invented numbers.

## Operating Context

OneEdu is a MERN web application (React 19 + Vite frontend, Express + MongoDB backend). Learners browse the public landing page and catalogue, register or sign in, then work in an authenticated shell with a branch sidebar, dashboard, search, role and specialization pages, a video Learning Studio, resume builder, feedback, and job application tracker. Administrators use a separate console for catalogue discovery jobs, catalogue review, users, feedback and login logs.

Learners use the product on desktop and mobile browsers, often while balancing study and early job hunting.

## Capabilities and Constraints

Confirmed capabilities: authentication, branch catalogue, specializations, roles, skills, courses with Learning Studio video lessons, career dashboard, job matching and search, application tracking, resume builder, notifications, feedback, and admin catalogue discovery/management.

Refinement constraints (confirmed for current work): preserve routes, payloads, authentication flow, visual identity, and factual copy claims; do not modify the backend, environment files, auth configuration, database data, seeders or migrations; use real catalogue/API content only and do not invent metrics, testimonials, learners, course data or outcomes.

Open/undecided: no formal pricing, certification or external audit claims are established.

## Brand Commitments

Name: OneEdu. Confirmed binding constraint for this work: preserve the existing Warm Editorial visual identity (cream canvas, forest-green primary, coral/ember accent, Fraunces display serif with Inter body) and the existing pragmatic, grounded voice. Avoid hype and invented proof.

## Evidence on Hand

Real product routes and UI in `frontend/src`; design tokens in `frontend/tailwind.config.js` and `frontend/src/index.css`; real product screenshots in `frontend/public/previews/`; landing photography in `frontend/src/pages/Home.jsx`; product and redesign record in `README.md` and `FINAL_REPORT.md`.

Absences not to fabricate: testimonials, customer logos, user counts or outcome statistics, benchmark metrics, pricing details, press mentions.

## Product Principles

1. Start from where the learner is: the branch is the anchor and every page should make the next step obvious.
2. Stay grounded in real catalogue and user data; never invent proof, progress or content.
3. Tie learning to a target: every skill, course and certification should connect to a role or a gap.
4. Let the learner own their progress and applications; state changes must be explicit and honest.
5. Make the path trustworthy and usable for everyone: accessible controls, clear empty/error/loading states, reduced-motion support and mobile-safe layouts.

## Accessibility & Inclusion

Existing project target: WCAG 2.1 A/AA checks via Playwright + axe, with keyboard-visible focus, labels, sufficient text contrast, reduced-motion support and no horizontal overflow at mobile and desktop widths. No external accessibility certification is established.
