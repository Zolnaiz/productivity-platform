/**
 * Every route the server has, asked by every role. A role without the route's permission is refused, a role with it is
 * not, and nobody is answered with a server error. The routes are read from the running application, so a new one is
 * walked without being added here. Records are named by an id nobody has: this is about who may ask, not what happens.
 */
import { INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MetadataScanner } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { UserRole } from '../../src/shared/constants';
import { PERMISSION_KEY } from '../../src/shared/decorators/permissions.decorator';
import { hasPermission } from '../../src/shared/roles';
import { bootApp, buildTeam, Client, clientFor, data } from './app';

interface Route {
  verb: 'get' | 'post' | 'patch' | 'put' | 'del';
  path: string;
  permission: string;
}

const NOBODY = '00000000-0000-4000-8000-000000000000';
const VERBS: Partial<Record<RequestMethod, Route['verb']>> = {
  [RequestMethod.GET]: 'get', [RequestMethod.POST]: 'post', [RequestMethod.PATCH]: 'patch', [RequestMethod.PUT]: 'put', [RequestMethod.DELETE]: 'del',
};

/** Open to everybody for their own record; somebody else's is refused below a manager, and nobody's id is somebody else's. */
const OWN_RECORD = /cv-file|\/history$|\/performance\/reviews\/[0-9a-f-]{36}\//;
const seesOthers = (role: UserRole) => role !== UserRole.VIEWER && role !== UserRole.USER;

let app: INestApplication;
let routes: Route[];
const clients = new Map<UserRole, Client>();

const routesOf = (from: INestApplication): Route[] => {
  const found: Route[] = [];
  for (const module of (from as any).container.getModules().values()) {
    for (const { metatype } of module.controllers.values()) {
      const base = Reflect.getMetadata(PATH_METADATA, metatype);
      for (const name of new MetadataScanner().getAllMethodNames(metatype.prototype)) {
        const handler = metatype.prototype[name];
        const permission = Reflect.getMetadata(PERMISSION_KEY, handler);
        const verb = VERBS[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
        if (!permission || !verb) continue;
        const path = `/${[base, Reflect.getMetadata(PATH_METADATA, handler)].filter((part) => part && part !== '/').join('/')}`;
        found.push({ verb, permission, path: path.replace(/\/{2,}/g, '/').replace(/:period/g, '2026-01').replace(/:\w+/g, NOBODY) });
      }
    }
  }
  return found;
};

beforeAll(async () => {
  app = await bootApp();
  routes = routesOf(app);
  const { owner } = await buildTeam(app);
  const { organizationId } = data(await owner.get('/auth/me'));
  const stamp = Date.now();
  for (const role of Object.values(UserRole)) {
    const email = `every.${role}.${stamp}@uc.test`;
    const invited = await owner.post('/auth/invitations', { email, role: UserRole.VIEWER });
    const answer = await clientFor(app).post(`/auth/invitations/token/${data(invited).token}/accept`, { firstName: 'Every', lastName: 'Role', password: 'Password123' });
    expect(answer.status).toBeLessThan(300);
    // The operator's role is given on the server only, so all six are set the same way.
    await app.get(DataSource).query('UPDATE users SET role = $1 WHERE email = $2 AND organization_id = $3', [role, email, organizationId]);
    clients.set(role, clientFor(app, data(await clientFor(app).post('/auth/login', { email, password: 'Password123' })).access_token));
  }
});

afterAll(async () => {
  await app?.close();
});

it('finds the routes', () => {
  expect(routes.length).toBeGreaterThan(180);
});

it.each(Object.values(UserRole))('answers %s as the table of roles says', async (role) => {
  const client = clients.get(role)!;
  const wrong: string[] = [];
  for (const { verb, path, permission } of routes) {
    const { status } = await client[verb](path, {});
    const allowed = hasPermission(role, permission) && (seesOthers(role) || !(permission === 'people:read' && OWN_RECORD.test(path) && verb !== 'del' && verb !== 'post'));
    if (status >= 500 || status === 401 || status === 429 || (status === 403) === allowed) {
      wrong.push(`${verb} ${path} (${permission}): ${status}, ${allowed ? 'allowed' : 'not allowed'}`);
    }
  }
  expect(wrong).toEqual([]);
}, 120_000);
