# Private Callroom video

- Add Audio Call and Video Call choices. Video requests microphone and camera on the initiating gesture, and its private invite identifies video mode for the guest. Never request a camera for audio links.
- Keep the existing voice relay for audio and exchange authenticated, bounded WebRTC signaling frames only in video rooms. Send video directly through WebRTC; never relay or record video. Keep audio if video cannot connect. Close tracks and the peer connection when ending or switching cameras off.
- Verify legacy audio UI, camera constraints and failure behavior, exact invite mode, framing and two-way video in two browser contexts before release. Random beta is out of scope.
