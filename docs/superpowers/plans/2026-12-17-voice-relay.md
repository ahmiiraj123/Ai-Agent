# Cross-network voice relay
- Mint provider credentials only after a verified host or unclaimed guest capability.
- A new host reserves a room, receives ICE configuration, gathers candidates, and publishes the encrypted offer. Old clients can still start with an offer.
- The invited guest reads the encrypted offer and requests its own short-lived credentials. End erases credentials/signaling as before.
- Limit issuance per room and globally; no provider key reaches the browser.
- Test denied, repeated, expired and valid requests, plus force-relay with two browsers before calling production fixed.
