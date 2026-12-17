# Private Agents development plan

Goal: one shared document Q&A product, customer-owned private workspaces and a
private sign-in link. Paid entitlement is required before production use.

1. Provision a dedicated development-only Neon project, managed sign-in and an
   explicitly private upload bucket. Never modify Schools resources.
2. Use verified Neon Auth subjects server-side. Enforce tenant separation at the
   database on every transaction, not via URL secrecy. Test two synthetic owners.
3. Serve a local file/chat preview. Build a server Q&A boundary with bounded input,
   paid entitlement, scoped retrieval, and citation validation. The model gets only
   the selected excerpts and has no tools or outbound action capability.
4. Integrate managed auth in a trusted preview origin, private object uploads,
   validated extraction and deletion, and the server DB role. Deny all until
   configured. Source citations only to the customer's authorized files.
5. Test payments using signed sandbox webhooks and enforce current entitlement and
   per-customer usage quotas. Do not enable real charges or accept real customer
   documents until hosting, privacy, and usage limits are reviewed.
