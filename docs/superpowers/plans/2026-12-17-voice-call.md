# Ai-Agent basic voice calls

- Add a separate page; keep existing agent storage and Q&A unchanged.
- Two peers only. One-time invite, independent host/guest capabilities, 30-minute room expiry.
- Browser encrypts offers, answers and ICE candidates with the invite key. Audio uses WebRTC DTLS-SRTP, not the signaling service.
- Neon function accepts only bounded signaling requests, stores encrypted signaling, and removes it on end or expiry. No recordings.
- Verify opaque SDP round-trip, tamper rejection, invite replay and role scope before release. No TURN dependency in this phase; strict networks may not connect.
