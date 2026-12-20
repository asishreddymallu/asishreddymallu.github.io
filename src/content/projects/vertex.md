---
title: MailTrace (team VERTEX)
summary: Smart India Hackathon 2026 team entry (SIH26106), email forensics that traces relay paths, checks SPF, DKIM and DMARC and scores phishing risk.
stack: [Python, FastAPI, React, PostgreSQL, Tailwind CSS]
year: 2026
order: 4
team: true
repo: https://github.com/Neoeon-dev/VERTEX
demo: https://vertex-iota-liard.vercel.app
sticker: { label: SIH 2026, accent: ball }
---

Upload a suspicious `.eml` file and MailTrace fingerprints it with SHA-256 before parsing,
then checks SPF, DKIM and DMARC with its own DNS queries, rebuilds the relay path from the
`Received` headers and looks up every IP and domain.

URLs and attachments are analysed without ever being opened or executed. A TF-IDF and
logistic-regression classifier and a weighted multi-signal risk engine explain each score,
and a correlation graph links emails that share infrastructure into campaigns. Findings
export as a forensic PDF report, backed by an append-only audit ledger.
