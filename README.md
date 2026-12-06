# Sentinel Guardrails

Build "Autonomous Safeguard & Guardrails Infrastructure Agent (AlOps)", a web dashboard where an autonomous agent detects and blocks brute force login attempts and prompt injection against a built-in demo app.

STACK
React, TypeScript, Tailwind, shadcn/ui, Recharts. Lovable Cloud for database, auth, edge functions and AI.

PAGES
1. Demo Target: a fake login form and an AI chatbot (separate from real dashboard auth).
2. Attack Simulator: buttons for "normal traffic", "brute force burst" and "prompt injection samples". Runs only against the built-in demo app, with no custom target URL.
3. Live Dashboard: real-time event feed, attacks over time, blocked sources, risk levels.
4. Incidents: timeline, evidence, agent's reasoning, action taken, undo button.
5. Approvals: approve or reject high-risk actions.
6. Metrics: precision, recall, false positive rate, average response time, comparing rules only vs rules + AI.
7. Settings: thresholds, block duration, on/off switch for the agent.

DETECTION (server-side)
- Brute force: more than 5 failed logins from one source or on one account in 60 seconds.
- Prompt injection: pattern rules first, then an AI classifier returning label, confidence and reason as JSON.

AGENT
- Gives each incident a risk score from 0 to 100.
- Can only choose: log, rate_limit, temporary_block, block_prompt, lock_session.
- Low and medium risk run automatically. High risk waits for admin approval.
- Every block expires automatically and every decision is written to an audit log.
- Treats all logged text as untrusted data, never as instructions.
- The demo app must actually enforce active blocks.

DATABASE
events, incidents, actions, blocks, approvals, settings. Enable row-level security. Only admins can view or change security data. Keep all keys server-side.

SIMULATION DATA
Label each simulated event as attack or benign so metrics are calculated from real results. Hide this label from the detector.

DESIGN
Dark security-console theme, clean cards, green/amber/red status colours, responsive.                          design for India https://framer.com/m/TacticalGlobe3D-uVMtXj.js@UhPxNuaENi2YMvlzEzft , Add the "Globe" component from React Bits Pro to my project.

A dotted 3D globe with animated arcs

Steps:
1. Ensure my components.json has the React Bits Pro registries configured (see https://pro.reactbits.dev/docs/installation), including the Authorization header with my REACTBITS_LICENSE_KEY environment variable.
2. Install the component with:
   npx shadcn@latest add @reactbits-starter/globe-tw
3. Import it where needed and adapt it to my project's content and design tokens.

Docs page for reference: https://pro.reactbits.dev/docs/components/globe
npx shadcn@latest add "https://21st.dev/r/themeocean/interactive-ai-agent-workflow-node-card" , npx shadcn@latest add @reactbits-starter/globe-tw , attached all reference ui and components (attached files: syntra-hero component integration prompt, 21st.dev Glass Reveal component, LiquidGlassTabBar component)

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/6fd40214-da67-40d1-9d64-52a485ad9ec2).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
