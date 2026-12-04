import { Router } from "express";
import multer from "multer";
import { attachUser, requireAuth } from "../middleware/auth.js";
import { authRouter } from "./auth.js";
import { adminRouter } from "./admin.js";
import { storage } from "../services/storage.js";
import * as documents from "../controllers/documentController.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

export const apiRouter = Router();

apiRouter.use(attachUser);
apiRouter.use("/auth", authRouter);
apiRouter.use("/admin", adminRouter);

apiRouter.get("/health", (_req, res) => {
  res.json({ ok: true, storage: storage.mode() });
});

apiRouter.get("/clients", requireAuth, documents.listClients);
apiRouter.post("/uploads", requireAuth, documents.createUpload);
apiRouter.put(
  "/uploads/:id/content",
  requireAuth,
  upload.single("file"),
  documents.uploadContent,
);
apiRouter.post("/ocr-jobs", requireAuth, documents.createOcrJob);
apiRouter.get("/ocr-jobs/:id", requireAuth, documents.getOcrJob);
apiRouter.get("/documents", requireAuth, documents.listDocuments);
apiRouter.get("/documents/:id", requireAuth, documents.getDocument);
apiRouter.post("/documents/:id/reparse", requireAuth, documents.reparseDocument);
apiRouter.post("/documents/:id/claim", requireAuth, documents.claim);
apiRouter.post("/documents/:id/process", requireAuth, documents.process);
apiRouter.post("/documents/:id/reject", requireAuth, documents.reject);
apiRouter.post("/documents/:id/archive", requireAuth, documents.archive);
apiRouter.patch("/documents/:id", requireAuth, documents.patchDocument);
apiRouter.get("/documents/:id/comments", requireAuth, documents.listComments);
apiRouter.post("/documents/:id/comments", requireAuth, documents.addComment);
apiRouter.get("/documents/:id/notes", requireAuth, documents.listNotes);
apiRouter.post("/documents/:id/notes", requireAuth, documents.addNote);
apiRouter.get("/documents/:id/file", requireAuth, documents.getFile);
apiRouter.get("/export/csv", requireAuth, documents.exportCsv);
