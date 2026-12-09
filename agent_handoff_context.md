# Context Handoff: Automated Car Auction Marketing System

**Target Audience:** The next AI Agent / Developer picking up this project.
**Purpose:** To provide full context on the recent architectural and design decisions established in prior conversations, so you can pick up exactly where we left off.

---

## 1. Background & Meta-Context
The user previously shared a conversation detailing an architectural flowchart and specific technical clarifications. After some initial troubleshooting with browser rendering, we successfully extracted the full context of their system design. This document serves as the "single source of truth" for the architectural decisions we aligned on.

---

## 2. Core System Architecture
The system is an **Automated Marketing Pipeline** for a car auction company.
* **Goal:** Take a list of auction vehicles and a list of customer emails, use an LLM to generate promotional copy, and automatically distribute the campaign.
* **Tech Stack Assumptions:** React/Vue (Frontend), Node.js/Python (Backend), PromptLayer (LLM Ops), Anthropic Claude (LLM), SendGrid/AWS SES (Email), AWS S3 (Storage).

### Data Flow Steps
1. Admin uploads a vehicle list and a CSV of customer emails to the **Frontend**.
2. Frontend sends payload to the **Backend API**.
3. Backend sends vehicle data + a prompt to **PromptLayer**.
4. PromptLayer forwards the request to **Anthropic Claude**.
5. Claude generates the marketing copy and returns it via PromptLayer.
6. Backend merges the AI copy with the email list and sends it to the **Email Service Provider**.
7. Email Provider delivers the HTML emails to buyers; frontend displays a success dashboard.

### Security Pivot (PII Protection)
* **Initial Flaw:** The original diagram routed the customer email CSV through PromptLayer and Claude.
* **Correction:** To comply with GDPR/CCPA, the architecture was modified. The backend now **decouples** the data. Only the vehicle specs are sent to the LLM. The customer email list stays securely on the backend and is merged with the generated text *after* Claude returns the copy.

---

## 3. Social Media Pivot & AWS S3 Ingestion Strategy
The project is pivoting from email distribution to **Social Media Distribution** (Meta Graph API, X API, TikTok).

* **The "Waiting Room" Problem:** Social media APIs require images. Holding 10MB images in the backend memory while waiting 10-20 seconds for Claude to generate text causes severe memory bloat and wastes massive outbound bandwidth if uploading to multiple platforms.
* **The Solution (S3 Ingestion):** The backend uploads raw images directly to an **AWS S3 Bucket** to get a public URL. The backend then sends only this tiny text URL to the social media APIs. The platforms' own servers download (ingest) the image directly from S3, saving backend bandwidth and rendering the images natively in the post.

---

## 4. Frontend UI Grouping & Labeling Strategy
* **The Problem:** The client might upload 100 random pictures for 10 different vehicles at once. If they dump them into a single upload box, the backend would require an expensive, complex local Vision AI pipeline to classify which photo belongs to which car.
* **The Solution (UI-Driven Determinism):** Instead of a single upload box, the Frontend UI is designed with **distinct, designated sections** for each specific vehicle.
* **Result:** The user manually sorts the images by uploading them into the correct sections. The frontend packages this into a structured JSON array (tying `client_vehicle_id`, `make`, `model`, and `raw_images` together) before sending it to the backend. This crowdsources the data labeling to the client and completely bypasses the need for an AI vision classifier.
