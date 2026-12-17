# Private Agents

Document Q&A with private customer workspaces and source citations.

Development only. Do not upload real customer files or connect payment credentials until authentication, workspace isolation and billing have been tested end to end. No secrets belong in this repository.

### Locked AI preview

The public app opens in local mode and makes no AI request. Open **Enable private AI preview** only for owner testing with synthetic documents. The form expects a dedicated owner preview access code, **not an OpenAI API key**. Enabling changes mode only; a network request occurs after an explicit question with matching excerpts. The browser sends only the question and relevant excerpts (plus opaque, request-local IDs) to the same-origin endpoint. The access code is in memory only, is not written to the URL or browser storage, and can be cleared by switching to local mode or leaving the page. The API key belongs only in the server-side secret configuration. This preview is not a customer login, subscription system, or production document ingestion flow.
