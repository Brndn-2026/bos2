import { Type } from "typebox";

export const EmailParams = Type.Object({
  email: Type.String({ format: "email", maxLength: 254 }),
});

export const RegisterBody = Type.Object(
  { userId: Type.String({ format: "uuid" }) },
  { additionalProperties: false },
);

// The part before @bmail.bos.
export const RenameBody = Type.Object(
  { name: Type.String({ maxLength: 64, pattern: "^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$" }) },
  { additionalProperties: false },
);

export const Role = Type.Union(["owner", "admin", "tester", "user"].map((role) => Type.Literal(role)));

// Owners come from OWNER_EMAILS, so "owner" can't be handed out.
export const SetRoleBody = Type.Object(
  {
    bmail: Type.String({ maxLength: 254 }),
    role: Type.Union(["admin", "tester", "user"].map((role) => Type.Literal(role))),
  },
  { additionalProperties: false },
);

export const Members = Type.Array(Type.Object({ bmail: Type.String(), role: Role }));

export const UserData = Type.Object({
  userId: Type.String({ format: "uuid" }),
  email: Type.String({ format: "email" }),
  bmail: Type.String(),
  role: Role,
  storageLimitBytes: Type.Integer({ minimum: 0 }),
  storageUsedBytes: Type.Integer({ minimum: 0 }),
  createdAt: Type.String({ format: "date-time" }),
});

export const ApiError = Type.Object({ error: Type.String() });

export const Health = Type.Object({
  status: Type.Union([Type.Literal("ok"), Type.Literal("unavailable")]),
  detail: Type.Optional(Type.String()),
});
