import { Router } from "express";
import { z } from "zod";
import type { RoleSlug } from "@docs-organizer/shared";
import {
  createUserWithPassword,
  deleteSessionsForUser,
  findUserByEmail,
  findUserById,
  listRoles,
  listUsersAdmin,
  setUserPassword,
  assignRoles,
  updateUserDetails,
} from "../db/users.js";
import {
  createClient,
  getClient,
  listClientEmployees,
  listClients,
  setClientEmployees,
  setClientUser,
  updateClient,
} from "../repositories/clientRepository.js";
import {
  requireAuth,
  requireOfficeAdmin,
  type AuthedRequest,
} from "../middleware/auth.js";
import { listAuditEvents } from "../repositories/auditRepository.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireOfficeAdmin);

const roleSlugSchema = z.enum(["client_user", "employee", "office_admin"]);

adminRouter.get("/roles", async (_req, res, next) => {
  try {
    const roles = await listRoles();
    res.json({ roles });
  } catch (err) {
    next(err);
  }
});

adminRouter.get("/users", async (_req, res, next) => {
  try {
    const users = await listUsersAdmin();
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/users", async (req, res, next) => {
  try {
    const body = z
      .object({
        email: z.string().email().max(320),
        password: z.string().min(8).max(200),
        name: z.string().min(1).max(120).nullable().optional(),
        roles: z.array(roleSlugSchema).optional(),
        clientId: z.string().uuid().optional(),
        emailVerified: z.boolean().optional(),
      })
      .parse(req.body);

    const existing = await findUserByEmail(body.email);
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }

    const roles = (body.roles as RoleSlug[] | undefined) ?? ["client_user"];
    const user = await createUserWithPassword({
      email: body.email,
      password: body.password,
      name: body.name,
      roles,
      emailVerified: body.emailVerified,
    });

    if (body.clientId && roles.includes("client_user")) {
      await setClientUser(body.clientId, user.id);
    }

    const adminUser = (await listUsersAdmin()).find((u) => u.id === user.id);
    res.status(201).json({ user: adminUser ?? user });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/users/:id", async (req, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const body = z
      .object({
        email: z.string().email().max(320).optional(),
        name: z.string().min(1).max(120).nullable().optional(),
        emailVerified: z.boolean().optional(),
        clientId: z.string().uuid().nullable().optional(),
      })
      .parse(req.body);

    const existing = await findUserById(id);
    if (!existing) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    if (body.email && body.email.toLowerCase() !== existing.email.toLowerCase()) {
      const clash = await findUserByEmail(body.email);
      if (clash && clash.id !== id) {
        res.status(409).json({ error: "An account with this email already exists" });
        return;
      }
    }

    await updateUserDetails(id, body);
    if (body.clientId !== undefined) {
      await setClientUser(body.clientId, id);
    }
    const adminUser = (await listUsersAdmin()).find((u) => u.id === id);
    res.json({ user: adminUser });
  } catch (err) {
    next(err);
  }
});

adminRouter.put("/users/:id/roles", async (req: AuthedRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const body = z.object({ roles: z.array(roleSlugSchema).min(1) }).parse(req.body);
    const existing = await findUserById(id);
    if (!existing) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const roles = body.roles as RoleSlug[];
    if (
      req.user!.id === id &&
      existing.roles.includes("office_admin") &&
      !roles.includes("office_admin")
    ) {
      res.status(400).json({
        error: "You cannot remove your own Office Admin role",
      });
      return;
    }

    await assignRoles(id, roles);
    const adminUser = (await listUsersAdmin()).find((u) => u.id === id);
    res.json({ user: adminUser });
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/users/:id/password", async (req, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const body = z
      .object({
        password: z.string().min(8).max(200),
        revokeSessions: z.boolean().optional(),
      })
      .parse(req.body);

    const existing = await findUserById(id);
    if (!existing) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    await setUserPassword(id, body.password);
    if (body.revokeSessions !== false) {
      await deleteSessionsForUser(id);
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

adminRouter.get("/clients", async (_req, res, next) => {
  try {
    const clients = await listClients();
    const withEmployees = await Promise.all(
      clients.map(async (client) => ({
        ...client,
        employees: await listClientEmployees(client.id),
      })),
    );
    res.json({ clients: withEmployees });
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/clients", async (req, res, next) => {
  try {
    const body = z
      .object({
        name: z.string().min(1).max(200),
        taxId: z.string().max(64).nullable().optional(),
        employeeIds: z
          .array(
            z.object({
              userId: z.string().uuid(),
              isPrimary: z.boolean().optional(),
            }),
          )
          .optional(),
      })
      .parse(req.body);

    const client = await createClient({ name: body.name, taxId: body.taxId });
    if (body.employeeIds?.length) {
      await setClientEmployees(
        client.id,
        body.employeeIds.map((e, index) => ({
          userId: e.userId,
          isPrimary: e.isPrimary ?? index === 0,
        })),
      );
    }
    res.status(201).json({
      client: {
        ...client,
        employees: await listClientEmployees(client.id),
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/clients/:id", async (req, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const body = z
      .object({
        name: z.string().min(1).max(200).optional(),
        taxId: z.string().max(64).nullable().optional(),
      })
      .parse(req.body);
    const existing = await getClient(id);
    if (!existing) {
      res.status(404).json({ error: "Client not found" });
      return;
    }
    const client = await updateClient(id, body);
    res.json({
      client: {
        ...client,
        employees: await listClientEmployees(client.id),
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.put("/clients/:id/employees", async (req, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const body = z
      .object({
        employees: z.array(
          z.object({
            userId: z.string().uuid(),
            isPrimary: z.boolean().optional(),
          }),
        ),
      })
      .parse(req.body);
    const existing = await getClient(id);
    if (!existing) {
      res.status(404).json({ error: "Client not found" });
      return;
    }
    await setClientEmployees(
      id,
      body.employees.map((e, index) => ({
        userId: e.userId,
        isPrimary: e.isPrimary ?? index === 0,
      })),
    );
    res.json({
      client: {
        ...existing,
        employees: await listClientEmployees(id),
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get("/audit", async (req, res, next) => {
  try {
    const documentId =
      typeof req.query.documentId === "string" ? req.query.documentId : undefined;
    const events = await listAuditEvents(documentId);
    res.json({
      events: events.map((row) => ({
        id: row.id,
        documentId: row.document_id,
        actorUserId: row.actor_user_id,
        action: row.action,
        details:
          typeof row.details === "string" ? JSON.parse(row.details) : row.details,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});
