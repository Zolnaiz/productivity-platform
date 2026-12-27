/** Unit test for navigation.ts: the menu. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentPage, sections, sidebarSections, visibleSections } from './navigation';

describe('the menu', () => {
  it('groups pages by subject, with no catch-all section', () => {
    expect(visibleSections(['user']).map((section) => section.id)).toEqual([
      'today',
      'work',
      'quality',
      'ideas',
      'growth',
      'notifications',
      'reports',
      'people',
      'support',
    ]);
    // An administrator also gets the team pages and administration, help still last.
    expect(visibleSections(['admin']).map((section) => section.id)).toEqual([
      'today',
      'team',
      'work',
      'quality',
      'ideas',
      'growth',
      'notifications',
      'reports',
      'people',
      'settings',
      'support',
    ]);
    expect(visibleSections(['admin']).some((section) => section.id === 'more')).toBe(false);
  });

  it('leaves notifications and help to the header, so the side menu holds the work', () => {
    expect(sidebarSections(['user']).map((section) => section.id)).toEqual([
      'today',
      'work',
      'quality',
      'ideas',
      'growth',
      'reports',
      'people',
    ]);
    // Their pages stay tabs of a section, so the header's links still land on a tabbed page.
    expect(currentPage('/feedback', visibleSections(['user']))?.section.id).toBe('support');
  });

  it('moves pages, never drops them: everything a role could open is still reachable', () => {
    for (const roles of [['user'], ['manager'], ['admin'], ['super_admin']]) {
      const reachable = visibleSections(roles).flatMap((section) => section.pages.map((page) => page.path));
      const permitted = sections
        .filter((section) => !section.roles || section.roles.some((role) => roles.includes(role)))
        .flatMap((section) => section.pages.filter((page) => !page.roles || page.roles.some((role) => roles.includes(role))))
        .map((page) => page.path);
      expect(new Set(reachable)).toEqual(new Set(permitted));
    }
  });

  it('keeps each page with its subject: goals and notes in my day, pay with growth, help with support', () => {
    const pathsOf = (id: string) =>
      visibleSections(['user']).find((section) => section.id === id)?.pages.map((page) => page.path);
    expect(pathsOf('today')).toEqual(expect.arrayContaining(['/dashboard', '/goals', '/notes', '/calendar']));
    expect(pathsOf('growth')).toEqual(expect.arrayContaining(['/skills', '/pay']));
    expect(pathsOf('support')).toEqual(['/help', '/feedback', '/usability']);
  });

  it('leaves out of a viewer’s menu the pages the server would refuse them', () => {
    const paths = visibleSections(['viewer']).flatMap((section) => section.pages.map((page) => page.path));
    // goals:read, worklogs:read, checkins:write, requests:use and expenses:read start at an employee (roles.ts).
    ['/goals', '/work-logs', '/weekly', '/requests', '/expenses'].forEach((path) => {
      expect(paths).not.toContain(path);
      expect(visibleSections(['user']).flatMap((section) => section.pages.map((page) => page.path))).toContain(path);
    });
    expect(paths).toEqual(expect.arrayContaining(['/dashboard', '/tasks', '/projects', '/fives', '/reports']));
  });

  it('gives a manager the team pages; staff do not see them', () => {
    const paths = (roles: string[]) => visibleSections(roles).flatMap((section) => section.pages.map((page) => page.path));
    expect(paths(['manager'])).toEqual(expect.arrayContaining(['/huddle', '/gemba', '/progress', '/plan', '/projects']));
    expect(paths(['user'])).not.toContain('/huddle');
  });

  it('gives a manager the staff list they invite from, and leaves the departments to administrators', () => {
    const people = (role: string) =>
      visibleSections([role], ['users:read']).find((section) => section.id === 'people')?.pages.map((page) => page.path);
    expect(people('manager')).toEqual(['/users', '/organization']);
    expect(people('admin')).toEqual(['/users', '/organization', '/departments']);
    // Who works where is for everybody to look up; the list with its rights is not.
    expect(people('user')).toEqual(['/organization']);
  });

  it('keeps the owner-only audit log from an admin who is not the owner', () => {
    const settings = (roles: string[], permissions: string[] = []) =>
      visibleSections(roles, permissions).find((section) => section.id === 'settings')?.pages.map((page) => page.path);
    expect(settings(['admin'], ['departments:read'])).toEqual(['/setup', '/admin']);
    // The organisation's owner is an `admin` in the browser too; the permission tells them apart.
    expect(settings(['admin'], ['organization:update', 'auditlog:read'])).toContain('/audit');
    expect(settings(['super_admin'])).toContain('/audit');
  });

  it('lists every page once', () => {
    const paths = sections.flatMap((section) => section.pages.map((page) => page.path));
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('points only at pages the application has', () => {
    const routes = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf-8');
    for (const section of sections) {
      for (const page of section.pages) {
        // "/tasks" is the page of `tasks/:taskId?` too.
        expect(routes, page.path).toMatch(new RegExp(`path="${page.path.slice(1)}(/:\\w+\\?)?"`));
      }
    }
  });

  it('knows which tab a page is, the half-year report included', () => {
    const all = visibleSections(['super_admin']);
    expect(currentPage('/reports/period', all)?.page.path).toBe('/reports/period');
    expect(currentPage('/reports', all)?.page.path).toBe('/reports');
    expect(currentPage('/tasks', all)?.section.id).toBe('work');
    // A page outside the menu belongs to no section and shows no tabs.
    expect(currentPage('/zone/plan-1/zone-1', all)).toBeUndefined();
  });
});
