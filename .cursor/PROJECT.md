# Docs Organizer

## Goal

An AI-powered document management platform.

The following is the goal of ths application.# Business Requirements Document

## Client Document Management System for Accounting Office

**Version:** 0.2 (Draft for review)
**Date:** 24 July 2026
**Prepared by:** Business Analysis

---

## 1. Purpose & Scope

This document defines the business and functional requirements for a web application that allows an accounting office to receive, track, and process accounting documents (invoices, credit notes, and bank statements) submitted by its clients. The application supports OCR-based data extraction, a configurable review/processing workflow, two-way communication between accounting staff and clients, and bank reconciliation.

Initial scale assumption: approximately 10 clients and 120 documents per month. The design should not artificially cap growth beyond this, but performance/OCR-cost optimization is not a priority for v1.

---

## 2. Actors & Roles

| Role | Description |
|---|---|
| **Client User** | An individual belonging to a Client company. A Client company may have multiple Client Users, all with access to that client's documents. |
| **Accounting Employee** | Office staff who process documents. Assigned to one or more clients; a client may have more than one employee assigned (queue model). |
| **Office Admin** | Configures clients, employees, assignments, custom document fields, and manages system-wide settings. |

---

## 3. Core Entities & Data Model

### 3.1 Entity Overview

| Entity | Description |
|---|---|
| **Client** | A company/organization served by the accounting office. Has one or more Client Users and one or more assigned Employees (one flagged as Primary). |
| **User** | Login account. Sub-types: Client User (linked to exactly one Client) or Office User (Employee or Admin). |
| **Document** | An uploaded file (Invoice, Credit Note, or Bank Statement) with status, OCR data, custom fields, and processing history. |
| **Transaction** | A line item belonging to a Bank Statement document (date, description, amount, balance), used for reconciliation. |
| **Comment** | A threaded message on a Document between an Employee and a Client User. Triggers email notification and drives status transitions. |
| **Note** | Free-text annotation added by a Client User to a Document. Does not notify anyone; visible to employees when they open the document. |
| **Custom Field Definition** | Admin-configured metadata field (e.g., ledger account code, cost center, VAT treatment) attached to a document type. |
| **Custom Field Value** | The value of a Custom Field Definition for a specific Document, filled in by the processing Employee. |
| **Reconciliation Match** | A link between one or more Invoice/Credit Note documents and one or more Bank Statement Transactions, with a match status (matched, partial, unmatched). |

### 3.2 Client ↔ Employee Assignment

- A Client can have multiple Employees assigned to its document queue (many-to-many).
- One assigned Employee is flagged as **Primary** for that Client.
- Any assigned Employee can view and process any document in the queue (first-come, first-served).
- New documents are auto-assigned to the Primary Employee on upload, but any assigned Employee can self-assign ("claim") a document, and the Admin can manually reassign a document to any Employee with access.

---

## 4. Document Types & OCR Extraction

| Document Type | Accepted Formats | OCR-Extracted Fields |
|---|---|---|
| **Invoice** | PDF, JPG, PNG | Supplier/customer name & tax ID, invoice number, date, line items, subtotal, VAT, total |
| **Credit Note** | PDF, JPG, PNG | Same as Invoice, plus reference to the original invoice number |
| **Bank Statement** | PDF, JPG, PNG, CSV, XLSX | Account holder, IBAN, statement period, opening/closing balance, and full line-by-line transaction list (date, description, amount, running balance) |

> Note: CSV/XLSX bank statement files are parsed directly (structured import) rather than OCR'd, since they are already machine-readable; OCR applies to PDF/image formats.

---

## 5. Document Status Lifecycle

**Statuses:**

- **Unprocessed** — initial state on upload, before any employee has started work
- **In Progress** — an employee has claimed/started reviewing the document
- **Needs Info** — automatically set when an employee posts a comment; returns to In Progress automatically when the client replies
- **Processed** — employee has validated OCR data, filled required custom fields, and closed out the document
- **Rejected** — terminal state for invalid submissions (duplicate, wrong client, unreadable) — reachable from Unprocessed or In Progress

**Automatic transitions:**

- Employee posts a comment → status becomes Needs Info + email to Client User(s)
- Client User replies to the comment thread → status becomes In Progress + email to the Employee(s)

**Manual transitions** (performed explicitly by an Employee):

- Unprocessed / any open state → In Progress (on claim)
- In Progress → Processed
- Unprocessed / In Progress → Rejected

---

## 6. Functional Requirements

### 6.1 Client Portal

- Client Users can log in and see only documents belonging to their own Client company.
- Upload one or multiple documents at a time (drag-and-drop / multi-select), specifying document type per upload or per batch.
- Accepted formats: PDF, JPG, PNG, CSV, XLSX.
- View a list of submitted documents with filters by type, status, and date.
- View the comment thread on a document and reply to it.
- Add free-text Notes to a document at any time, including after it has been marked Processed.
- The portal does not display which Employee(s) are handling a document — only status is shown.

### 6.2 Employee Portal

- View a queue of documents across all assigned Clients, filterable by Client, document type, and status.
- Claim (self-assign) an unclaimed or unassigned document from the queue.
- Open a document to see the original file alongside extracted OCR data (or parsed CSV/XLSX data for bank statements), and correct/validate fields.
- Fill in Custom Fields configured for that document type (e.g., ledger account code, cost center, VAT treatment) as part of processing.
- Post comments to the Client and view/reply within the same thread.
- View Client Notes attached to a document (read-only from the Employee side; no notification triggered).
- Mark a document Processed once all required fields are complete, or Rejected with a reason.
- View and act on Reconciliation Match suggestions for bank statement transactions against invoices/credit notes.

### 6.3 Admin Functions

- Manage Clients: create/edit client profiles, manage their Client Users.
- Manage Employees and assign/unassign them to Clients; designate the Primary Employee per Client.
- Reassign any document to any Employee with access to that Client's queue.
- Configure Custom Field Definitions per document type (field name, data type, required/optional), which then appear on matching documents for Employees to fill in during processing.
- View audit history across all documents (who uploaded, commented, changed status, or edited fields, and when).

### 6.4 Notifications

| Event | Notify | Channel |
|---|---|---|
| Employee posts a comment | Client User(s) for that Client | Email |
| Client User replies to a comment thread | Assigned Employee(s) for that Client | Email |
| Client adds a Note | No one (silent) | — |
| New document uploaded | To be confirmed — see Open Item Q1 | Email (proposed) |
| Document marked Processed | To be confirmed — see Open Item Q2 | Email (proposed) |

### 6.5 Reconciliation

- The system attempts to automatically match Invoice/Credit Note totals against Bank Statement Transactions for the same Client (by amount, and date proximity/reference where available).
- Each match is scored as Matched, Partial (e.g., a transaction covers multiple invoices, or vice versa), or Unmatched.
- Employees can confirm a suggested match, reject it, or manually link a document to a transaction.
- Unmatched transactions and unmatched invoices/credit notes are surfaced in the Employee queue for manual review.

### 6.6 Custom Fields

- Admin defines one or more Custom Fields per document type (e.g., "Ledger Account Code", "Cost Center", "VAT Treatment"), each with a data type (text, number, date, single-select list) and a required/optional flag.
- Custom Field Definitions can be changed over time; existing documents retain the values captured at the time they were processed.
- Required Custom Fields must be completed before a document can be marked Processed.

### 6.7 Retention & Deletion

- Documents cannot be hard-deleted by any role, in line with statutory accounting record-keeping obligations.
- Employees/Admins may archive a document (hide from default views) without removing it from the system.
- Full audit trail (uploads, edits, status changes, comments) is retained indefinitely alongside the document.

---

## 7. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Multi-tenancy** | Strict data isolation: a Client User must never be able to view another Client's data. |
| **Audit Trail** | All uploads, status changes, field edits, and comments are logged with user and timestamp. |
| **Data Retention** | No hard delete; archive-only, indefinite retention. |
| **Scale (initial)** | ~10 clients, ~120 documents/month; architecture should not preclude future growth. |
| **File Handling** | Support PDF, JPG, PNG, CSV, XLSX uploads; multi-file upload. |
| **Security** | Role-based access control (Client User / Employee / Admin); see Open Items for authentication method (2FA, SSO). |
| **Localization** | See Open Items — language(s) to support. |

---

## 8. Open Items — Require Decision

- **Q1:** On new document upload, should all assigned Employees for that Client be emailed, or only the Primary Employee?
  - They don't need to be emailed. Document are assigned to employees' queues, and employees can check the queue for new documents. Emailing all assigned employees may create unnecessary noise.
- **Q2:** Should the Client be emailed automatically when a document is marked Processed?
  - no
- **Q3:** Authentication requirements — plain email/password, or 2FA / SSO?
  - plain email/password. Keep existing strategy in the MVP
- **Q4:** UI language(s) — Portuguese, English?
  - Portugues default. Supports english. Keep existing strategy in the MVP
- **Q5:** Reconciliation matching rules in detail — exact amount match only, tolerance range, date-window logic, and how partial matches (split payments, combined invoices) should be presented to the Employee.
    - No reconciliation matching rules in detail. Keep existing strategy in the MVP
- **Q6:** Reporting needs — e.g., turnaround-time reports, overdue-document alerts, per-client processing volume, for Admin oversight.
    - not for v1
- **Q7:** Should there be a maximum file size per upload, and expected average file sizes (to size storage)?
-   - Make decision yourself

---


## Stack

Frontend
- React
- TypeScript

Backend
- Node.js
- TypeScript

AI
- OCR
- Embeddings
- LLM providers

## Architecture

frontend/

backend/

shared/

...

## Principles

The backend owns business logic.

The frontend owns presentation.

AI is an assistant, never the source of truth.

Every AI result must be validated.

Large files should be streamed.

Security is mandatory.

Simplicity over cleverness

Prefer code that a junior developer can understand.

Every abstraction should solve an existing problem.

Every dependency should earn its place.

Every feature should degrade gracefully.

If the AI fails,
the application must continue working.

The user should never lose data because an AI request failed.

Deterministic code > AI magic.
