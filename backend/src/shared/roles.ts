import { UserRole } from './constants';

/**
 * Which roles each role may hand out.
 *
 * There is one table because there is one rule. It was written twice before —
 * once for invitations and once for changing an existing member's role — and
 * the two copies disagreed: an organization admin could invite a manager but
 * could not promote a colleague to manager, and `manager` and `viewer` were
 * missing from the second table entirely.
 *
 * The rule is that you may only assign a role strictly below your own. Nobody
 * can hand out their own level, so no path through the API produces a second
 * super admin — that seat is created by seeding and by nothing else.
 */
const assignableRoles: Record<string, UserRole[]> = {
  [UserRole.SUPER_ADMIN]: [
    UserRole.ORGANIZATION_ADMIN,
    UserRole.ADMIN,
    UserRole.MANAGER,
    UserRole.USER,
    UserRole.VIEWER,
  ],
  [UserRole.ORGANIZATION_ADMIN]: [UserRole.ADMIN, UserRole.MANAGER, UserRole.USER, UserRole.VIEWER],
  [UserRole.ADMIN]: [UserRole.MANAGER, UserRole.USER, UserRole.VIEWER],
  [UserRole.MANAGER]: [UserRole.USER, UserRole.VIEWER],
  [UserRole.USER]: [],
  [UserRole.VIEWER]: [],
};

/** The roles `actor` is allowed to grant. Empty for anyone who grants nothing. */
export const rolesAssignableBy = (actor: string | undefined): UserRole[] =>
  assignableRoles[actor ?? ''] ?? [];

/** Whether `actor` may set somebody's role to `target`. */
export const canAssignRole = (actor: string | undefined, target: UserRole): boolean =>
  rolesAssignableBy(actor).includes(target);

/**
 * What each role may do.
 *
 * This list used to be a hint the client read to decide which buttons to draw,
 * while the server checked nothing beyond "is this person signed in" — so a
 * viewer who sent the request by hand could delete a project. It is now what
 * `PermissionsGuard` enforces on every operations route, which means the
 * buttons the client hides and the requests the server refuses come from the
 * same table and cannot drift apart.
 *
 * The roles nest: everything a user may do, a manager may do. Writing them
 * cumulatively is what makes that true rather than merely intended.
 */
const viewer = [
  // An inbox is personal, so every role that can sign in has one — including
  // the viewer, who is told when an audit they have to walk is due.
  'notifications:read',
  'notifications:update',
  'projects:read',
  'tasks:read',
  'audits:read',
  'templates:read',
  'zones:read',
  // Who is in which department, and which department answers for an area.
  // Everybody reads it: it is the shape of the organization, and a zone page
  // that cannot name the department responsible for the area is a worse
  // answer than one that can.
  'departments:read',
  // Who is who: the names on tasks, reports and areas. Not the staff list,
  // which carries contact details and is a manager's.
  'users:directory',
  // The 5S standard an organization works to, and the registers kept against
  // it. Read by everybody, because a standard nobody can read is not one.
  'guidelines:read',
  'attachments:read',
  'reports:read',
  // What others have suggested, and what became of it.
  'ideas:read',
  // Anybody with an account may ask for it to be deleted.
  'account:request-deletion',
  // And may tell the administrators what is wrong with the product.
  'feedback:create',
  // Their own notes, which nobody else reads.
  'notes:own',
  // Their own focus sessions and the badges their own records earn.
  'personal:own',
  // Saying how usable the system is (SUS, measure K7). Everybody who uses it
  // is asked, the viewer included: an answer from only those who can change
  // things would measure the wrong people.
  'sus:answer',
  // The organisation map and people's cards (M4, M13). What a card shows depends on who looks (people.ts):
  // workload and pressure only to managers and the person, a feeling only to the person and, if shared, their manager.
  'people:read',
];

const user = [
  ...viewer,
  'tasks:update',
  // Their own list: writing down what they are about to do. Giving work to
  // somebody else stays with `tasks:create`.
  'tasks:create-own',
  'worklogs:read',
  'worklogs:create',
  'time:read',
  'time:create',
  'goals:read',
  'goals:create',
  'goals:update',
  'expenses:read',
  'expenses:create',
  'audits:create',
  'attachments:create',
  // Red-tagging is the one thing on a 5S programme that has to be open to
  // whoever is standing in front of the clutter. It is deliberately not
  // `zones:update`: an operator may say "this does not belong here" without
  // being able to move a wall.
  'redtags:create',
  // Recording that an area was cleaned belongs to whoever cleaned it. Like
  // red-tagging, it is deliberately not `zones:update`: it writes one date
  // and nothing else.
  'zones:clean',
  // Filling in the improvement register and the red-tag cards is the same
  // kind of act as raising a tag: whoever found the thing writes it down.
  'guidelines:update',
  // Anybody doing the work may say how it could be better.
  'ideas:create',
  // One's own week: what got done, what is next, what is in the way.
  'checkins:write',
  // Adding documents to one's own task and sending them for review (deliverables.ts checks it is theirs).
  'deliverables:create',
  // Asking for something and deciding what was asked of oneself (M1); whose request it is, is checked per request.
  'requests:use',
];

const manager = [
  ...user,
  'projects:create',
  'projects:update',
  'tasks:create',
  'tasks:delete',
  'audits:update',
  'zones:update',
  'expenses:update',
  'attachments:delete',
  'users:read',
  // A line manager may bring an operator onto their own shift. The role
  // hierarchy above already limits them to `user` and `viewer`; revoking
  // somebody else's pending invitation stays with administrators.
  'invitations:read',
  'invitations:create',
  // Signing off a month that has ended. It freezes the report as it stands,
  // which is a line manager's call about their own month.
  'reports:close',
  // Deciding what to do with an idea, and giving out the work it calls for.
  'ideas:review',
  // The team's weeks, problems first: what a line manager most needs to hear.
  'checkins:team',
  // Walking the floor, and the week's walks against the target.
  'gemba:walk',
  // Checking that a finished 5S fix was done properly, before the area is
  // audited again.
  'fixes:signoff',
  // How loaded each person is before giving them more (M12). Whoever assigns work needs to see it; the
  // people themselves see their own tasks, not a ranking of colleagues.
  'workload:read',
  // Approving or returning another person's work documents; never one's own (deliverables.ts).
  'deliverables:review',
  // A person's work profile: weekly capacity, skills, team, badge number (M4, M12).
  'people:update',
  // Directives given to them: accept, break into projects, finish (M14).
  'directives:read',
];

const admin = [
  ...manager,
  'projects:delete',
  'zones:create',
  'zones:delete',
  'templates:create',
  'templates:update',
  'templates:delete',
  // Changing the shape of the organization is an administrator's job, not a
  // line manager's — the same level as creating and retiring zones.
  // Rewriting the standard everybody else is judged against is not the same
  // act as filling in a register against it, so it sits with the other
  // administrator powers rather than beside `guidelines:update`.
  'guidelines:manage',
  'departments:create',
  'departments:update',
  'departments:delete',
  'users:update',
  'users:delete',
  'invitations:delete',
  // Unfreezing a month changes a report people may already have been shown,
  // so it sits a level above closing one.
  'reports:reopen',
  // Whether the evidence survived a restore: a question about the whole
  // organization's store, for whoever looks after the workspace - which is
  // the administrator who registered it.
  'attachments:check',
  // Reading what members have reported about the product.
  'feedback:read',
  // Opening and closing a round of the SUS questionnaire, and reading what it
  // comes to - totals only, never one person's answers.
  'sus:manage',
  // The shape of the map: branches and standing teams, and who sits where (M13); and the rule for giving out work.
  'org:update',
  // Giving work past the organisation's limit when it is set to "limit" (M12).
  'workload:override',
];

// The boss: gives directives to managers and sees the big picture (M14).
// Taking the organization's whole record away as a file is the owner's alone (operations/organization-export.ts).
const organizationAdmin = [...admin, 'organization:update', 'organization:export', 'auditlog:read', 'directives:create'];

const rolePermissions: Record<UserRole, string[]> = {
  [UserRole.SUPER_ADMIN]: [
    ...organizationAdmin,
    'organizations:read',
    'organizations:create',
    'organizations:update',
    'organizations:delete',
  ],
  [UserRole.ORGANIZATION_ADMIN]: organizationAdmin,
  [UserRole.ADMIN]: admin,
  [UserRole.MANAGER]: manager,
  [UserRole.USER]: user,
  [UserRole.VIEWER]: viewer,
};

/** Everything this role may do. Empty for a role nobody recognises. */
export const permissionsFor = (role: string | undefined): string[] =>
  rolePermissions[role as UserRole] ?? [];

/** Whether this role may do this one thing. */
export const hasPermission = (role: string | undefined, permission: string): boolean =>
  permissionsFor(role).includes(permission);

/** Every permission the table names, for tests that check routes against it. */
export const allPermissions = (): string[] => [
  ...new Set(Object.values(rolePermissions).flat()),
];
