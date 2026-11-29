# ARFTECH LIMITED — Corporate Website

A responsive static corporate website for ARFTECH LIMITED, hosted on Render.

## Website
- Production domain: https://arftech.com.ng/
- Hosting: Render Static Site
- Source: this GitHub repository
- Deployment: commits to the configured production branch are published through Render auto-deploy.

## Site files
- `index.html` — homepage and corporate overview
- `about.html` — company profile
- `services.html` — eight approved capability divisions
- `approach.html` — delivery approach
- `contact.html` — business enquiry information
- `privacy.html` — website privacy notice
- `styles.css` and `script.js` — shared presentation and interactions
- `robots.txt` and `sitemap.xml` — search-engine discovery

## Run locally
Open `index.html` in a browser. No build step or package installation is required.

## Deployment
The production site is deployed through Render. Keep the Render service connected to the intended repository and production branch with auto-deploy enabled. Do not configure GitHub Pages as a second production host unless a deliberate hosting migration is approved.

## Command Centre
The proposed internal Command Centre is a separate application, not a feature of this static website. Its architecture baseline is in [docs/command-centre-architecture.md](docs/command-centre-architecture.md).

The current public website does not provide user accounts, server-side form processing, payment processing or an operational administration backend. Do not add a public-facing admin login until a real authentication and server-side authorisation system is implemented and reviewed.

## Security
- Never commit API keys, passwords, tokens, customer records or private documents.
- Store deployment secrets in the hosting provider's environment/secret management.
- Review privacy, security and company claims before publishing changes.
- Test changes before production deployment; Render auto-deploys commits on the configured branch.

## Design
The visual direction uses a charcoal foundation, warm off-white surfaces and restrained green accents. Typography uses Manrope and DM Sans with system fallbacks.
