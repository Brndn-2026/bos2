// Roles: owner > admin > tester and user. Owners and admins manage the others.
import { ApiError, EmailParams, Members, SetRoleBody } from "./schemas.js";

export function registerRoles(app, { store, authorize, errors, security }) {
  const schema = (rest) => ({ security, params: EmailParams, ...rest, response: { ...errors, ...rest.response } });

  // The caller's record, if they are an owner or admin.
  const manager = async (request, reply) => {
    const user = await store.find(request.params.email.toLowerCase());
    if (user?.role === "owner" || user?.role === "admin") return user;
    reply.code(403).send({ error: "Only owners and admins can manage roles" });
  };

  app.get(
    "/api/roles/:email",
    { preValidation: authorize, schema: schema({ response: { 200: Members } }) },
    async (request, reply) => {
      if (!(await manager(request, reply))) return reply;
      return store.members();
    },
  );

  app.patch(
    "/api/roles/:email",
    { preValidation: authorize, schema: schema({ body: SetRoleBody, response: { 200: Members, 404: ApiError } }) },
    async (request, reply) => {
      const me = await manager(request, reply);
      if (!me) return reply;
      const { bmail, role } = request.body;
      const target = await store.findByBmail(bmail);
      if (!target) return reply.code(404).send({ error: "No BOS account has that bmail address" });
      // Only an owner can make or unmake an admin, and owners are never changed here.
      const adminChange = role === "admin" || target.role === "admin";
      if (target.role === "owner" || (adminChange && me.role !== "owner")) {
        return reply.code(403).send({ error: "You can't change that role" });
      }
      await store.setRole(target.email, role);
      return store.members();
    },
  );
}
