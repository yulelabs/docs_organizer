import type { Response, NextFunction } from "express";
import { z } from "zod";
import type { InvoiceFields } from "@docs-organizer/shared";
import { emptyInvoiceFields } from "@docs-organizer/shared";
import {
  getDocumentById,
  updateDocument,
} from "../db/documents.js";
import type { AuthedRequest } from "../middleware/auth.js";
import {
  canAccessDocument,
  claimDocument,
  createUploadForUser,
  getDocumentDetail,
  getJobForUser,
  listClientsForUser,
  listDocumentsForUser,
  markProcessed,
  rejectDocument,
  reparseDocumentFields,
  softArchiveDocument,
  startExtraction,
  updateDocumentFields,
} from "../services/documentService.js";
import { storage } from "../services/storage.js";
import { query } from "../db/client.js";
import { recordAuditEvent } from "../repositories/auditRepository.js";

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

export async function listClients(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const clients = await listClientsForUser(req.user!);
    res.json({ clients });
  } catch (err) {
    next(err);
  }
}

export async function createUpload(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = z
      .object({
        fileName: z.string().min(1).max(255),
        mimeType: z.string().min(1),
        sizeBytes: z.number().int().nonnegative().optional(),
        documentType: z
          .enum(["invoice", "credit_note", "bank_statement"])
          .default("invoice"),
        clientId: z.string().uuid().optional(),
      })
      .parse(req.body);

    const result = await createUploadForUser(req.user!, {
      fileName: body.fileName,
      mimeType: body.mimeType,
      sizeBytes: body.sizeBytes ?? 0,
      documentType: body.documentType,
      clientId: body.clientId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function uploadContent(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await getDocumentById(paramId(req.params.id));
    if (!document || !(await canAccessDocument(req.user!, document))) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "Missing file upload" });
      return;
    }

    await storage.putLocal(
      document.storageKey,
      req.file.buffer,
      req.file.mimetype || document.mimeType,
    );

    const updated = await updateDocument(document.id, {
      sizeBytes: req.file.size,
      extractionStatus: "pending",
    });
    res.json({ document: updated });
  } catch (err) {
    next(err);
  }
}

export async function createOcrJob(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = z.object({ documentId: z.string().uuid() }).parse(req.body);
    const result = await startExtraction(req.user!, body.documentId);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getOcrJob(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await getJobForUser(req.user!, paramId(req.params.id));
    if (!result) {
      res.status(404).json({ error: "Job not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listDocuments(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const status =
      typeof req.query.status === "string"
        ? (req.query.status as
            | "unprocessed"
            | "in_progress"
            | "needs_info"
            | "processed"
            | "rejected")
        : undefined;
    const documentType =
      typeof req.query.documentType === "string"
        ? (req.query.documentType as "invoice" | "credit_note" | "bank_statement")
        : undefined;
    const result = await listDocumentsForUser(req.user!, {
      q,
      status,
      documentType,
      includeArchived: req.query.includeArchived === "true",
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getDocument(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await getDocumentDetail(req.user!, paramId(req.params.id));
    if (!result) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function reparseDocument(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await reparseDocumentFields(
      req.user!,
      paramId(req.params.id),
    );
    res.json({ document });
  } catch (err) {
    next(err);
  }
}

export async function claim(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await claimDocument(req.user!, paramId(req.params.id));
    res.json({ document });
  } catch (err) {
    next(err);
  }
}

export async function process(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await markProcessed(req.user!, paramId(req.params.id));
    res.json({ document });
  } catch (err) {
    next(err);
  }
}

export async function reject(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = z.object({ reason: z.string().min(1).max(500) }).parse(req.body);
    const document = await rejectDocument(
      req.user!,
      paramId(req.params.id),
      body.reason,
    );
    res.json({ document });
  } catch (err) {
    next(err);
  }
}

export async function archive(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await softArchiveDocument(
      req.user!,
      paramId(req.params.id),
    );
    res.json({ document });
  } catch (err) {
    next(err);
  }
}

export async function patchDocument(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = z
      .object({
        fields: z
          .object({
            vendor: z.string().nullable().optional(),
            invoiceNumber: z.string().nullable().optional(),
            invoiceDate: z.string().nullable().optional(),
            dueDate: z.string().nullable().optional(),
            currency: z.string().nullable().optional(),
            subtotal: z.number().nullable().optional(),
            tax: z.number().nullable().optional(),
            total: z.number().nullable().optional(),
            nif: z.string().nullable().optional(),
            category: z.string().nullable().optional(),
            notes: z.string().nullable().optional(),
            originalInvoiceNumber: z.string().nullable().optional(),
          })
          .optional(),
      })
      .parse(req.body);

    const document = await updateDocumentFields(
      req.user!,
      paramId(req.params.id),
      body.fields ?? {},
    );
    res.json({ document });
  } catch (err) {
    next(err);
  }
}

export async function listComments(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await getDocumentById(paramId(req.params.id));
    if (!document || !(await canAccessDocument(req.user!, document))) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const result = await query<{
      id: string;
      document_id: string;
      author_user_id: string;
      body: string;
      created_at: Date | string;
    }>(
      `SELECT * FROM document_comments WHERE document_id = $1 ORDER BY created_at ASC`,
      [document.id],
    );
    res.json({
      comments: result.rows.map((row) => ({
        id: row.id,
        documentId: row.document_id,
        authorUserId: row.author_user_id,
        body: row.body,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function addComment(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = z.object({ body: z.string().min(1).max(5000) }).parse(req.body);
    const document = await getDocumentById(paramId(req.params.id));
    if (!document || !(await canAccessDocument(req.user!, document))) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const inserted = await query<{
      id: string;
      document_id: string;
      author_user_id: string;
      body: string;
      created_at: Date | string;
    }>(
      `INSERT INTO document_comments (document_id, author_user_id, body)
       VALUES ($1, $2, $3) RETURNING *`,
      [document.id, req.user!.id, body.body],
    );
    const isStaff =
      req.user!.roles.includes("employee") ||
      req.user!.roles.includes("office_admin");
    await updateDocument(document.id, {
      status: isStaff ? "needs_info" : "in_progress",
    });
    await recordAuditEvent({
      documentId: document.id,
      actorUserId: req.user!.id,
      action: "document.commented",
    });
    const row = inserted.rows[0];
    res.status(201).json({
      comment: {
        id: row.id,
        documentId: row.document_id,
        authorUserId: row.author_user_id,
        body: row.body,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listNotes(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await getDocumentById(paramId(req.params.id));
    if (!document || !(await canAccessDocument(req.user!, document))) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const result = await query<{
      id: string;
      document_id: string;
      author_user_id: string;
      body: string;
      created_at: Date | string;
    }>(
      `SELECT * FROM document_notes WHERE document_id = $1 ORDER BY created_at ASC`,
      [document.id],
    );
    res.json({
      notes: result.rows.map((row) => ({
        id: row.id,
        documentId: row.document_id,
        authorUserId: row.author_user_id,
        body: row.body,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function addNote(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = z.object({ body: z.string().min(1).max(5000) }).parse(req.body);
    const document = await getDocumentById(paramId(req.params.id));
    if (!document || !(await canAccessDocument(req.user!, document))) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    if (!req.user!.roles.includes("client_user")) {
      res.status(403).json({ error: "Only client users can add notes" });
      return;
    }
    const inserted = await query<{
      id: string;
      document_id: string;
      author_user_id: string;
      body: string;
      created_at: Date | string;
    }>(
      `INSERT INTO document_notes (document_id, author_user_id, body)
       VALUES ($1, $2, $3) RETURNING *`,
      [document.id, req.user!.id, body.body],
    );
    const row = inserted.rows[0];
    res.status(201).json({
      note: {
        id: row.id,
        documentId: row.document_id,
        authorUserId: row.author_user_id,
        body: row.body,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getFile(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const document = await getDocumentById(paramId(req.params.id));
    if (!document || !(await canAccessDocument(req.user!, document))) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const buffer = await storage.readBuffer(document.storageKey);
    const filename = document.organizedName ?? document.originalName;
    res.setHeader("Content-Type", document.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${filename.replace(/"/g, "")}"`,
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportCsv(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const { items } = await listDocumentsForUser(req.user!, {
      includeArchived: false,
    });
    const header = [
      "id",
      "document_type",
      "status",
      "original_name",
      "organized_name",
      "vendor",
      "invoice_number",
      "invoice_date",
      "total",
      "created_at",
    ];
    const escape = (value: unknown) => {
      const str = value == null ? "" : String(value);
      if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
      return str;
    };
    const rows = items.map((doc) =>
      [
        doc.id,
        doc.documentType,
        doc.status,
        doc.originalName,
        doc.organizedName,
        doc.fields.vendor,
        doc.fields.invoiceNumber,
        doc.fields.invoiceDate,
        doc.fields.total,
        doc.createdAt,
      ]
        .map(escape)
        .join(","),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="documents.csv"',
    );
    res.send([header.join(","), ...rows].join("\n"));
  } catch (err) {
    next(err);
  }
}

void (emptyInvoiceFields as () => InvoiceFields);
