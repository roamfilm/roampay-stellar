# Testing the handoff

**Research status · 29 December 2026.** These are public accounts of related problems. The people who wrote them have not been recruited to try RoamPay. No independent product interviews, endorsements, willingness-to-pay results or adoption figures are claimed.

## Where this might fit

The first audience is an editor who coordinates a small crew, delivers a review export outside the invoicing system and agrees on recipient amounts before invoicing. A client who already has a Testnet wallet can try it. The demo is also usable without one.

| Public evidence | What it suggests | How the prototype responds |
| --- | --- | --- |
| [A videographer describes a client asking for files before the balance was paid](https://www.reddit.com/r/videography/comments/10kddat/) | Approval and delivery sometimes happen at different times. | The issuer chooses Review copy or Final export. That stage is covered by the invoice signature. A preview receipt never proves delivery of a later master. |
| [An editor describes a long pause after revisions](https://www.reddit.com/r/editors/comments/1mhxbxc/) | A project can outlive the thread where the last version was discussed. | Both parties can use the original link to locate the payment. The JSON receipt can be checked against an exact file. The receipt does not settle disputes over scope. |
| [A client reports paying an editor in advance and receiving only a draft](https://www.reddit.com/r/NewTubers/comments/136a863/) | Paying early also exposes the client to risk. | A client checks a local file, sees the stage, verifies the signer against a known public address and reviews the maximum debit before choosing to sign. There is no escrow or guarantee of future delivery. |
| [A discussion of invoicing and payment schedules](https://www.reddit.com/r/videography/comments/wtb645/) | Clients with formal invoice cycles may have no reason to change payment systems. | Treat wallet adoption and upfront crew splits as open questions. A file receipt alone may be more useful to these teams. |

These anecdotes are self-selected. They cannot establish demand for Stellar payments or estimate how common the problem is.

## Product test

[Open the two-minute test](https://roamfilm.github.io/roampay-stellar/feedback.html). Use the example clip and fictional billing data. No real client work or wallet is needed.

1. Ask an editor and a client separately to describe their most recent handoff before showing the demo. Record which file they expected, who decided it was final and when they paid.
2. Ask them to find the sound designer’s share, try a different file, then locate a signed sample payment. Avoid coaching until they ask for help.
3. Ask what the receipt proves and whether they would use this workflow. Look for misunderstandings about legal approval, escrow, private links, wallet ownership, the extra reserve and edits that create a separate payable invoice.
4. Record role, completed tasks, assistance, objections and requested changes only with consent. Keep raw private responses out of the repository. The optional GitHub issue path is public and needs the participant's own review and submission.

## Evidence standard

Treat an answer from the project creator as founder context. Keep that separate from independent responses. Separate observed sessions from self-reports. Count distinct respondents and incomplete attempts, report contradictory examples, and never treat page views or automated payments as user adoption. Revisit the product if clients prefer existing tools or cannot understand the receipt unaided.
