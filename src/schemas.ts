import { Type, type Static } from "typebox";

export const EmailParams = Type.Object({
  email: Type.String({ format: "email", maxLength: 254 }),
});

export const RegisterBody = Type.Object(
  { userId: Type.String({ format: "uuid" }) },
  { additionalProperties: false },
);

export const UserData = Type.Object({
  userId: Type.String({ format: "uuid" }),
  email: Type.String({ format: "email" }),
  bmail: Type.String(),
  storageLimitBytes: Type.Integer({ minimum: 0 }),
  storageUsedBytes: Type.Integer({ minimum: 0 }),
  createdAt: Type.String({ format: "date-time" }),
});
export type UserData = Static<typeof UserData>;

export const ApiError = Type.Object({ error: Type.String() });

export const Health = Type.Object({
  status: Type.Union([Type.Literal("ok"), Type.Literal("unavailable")]),
  detail: Type.Optional(Type.String()),
});
