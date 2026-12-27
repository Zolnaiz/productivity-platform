/**
 * Left navigation built from navigation.ts: one row per subject the person may open.
 *
 * Notifications, help and the account live in the header (Header.tsx), so the
 * menu is only the work: my day, the team, the tasks, 5S, ideas, my card and
 * reports, with administration last for those who have it.
 */
import React from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../contexts/AuthContext";
import { currentPage, sidebarSections, visibleSections } from "./navigation";

const Sidebar: React.FC = () => {
  const [collapsed, setCollapsed] = React.useState(false);
  const { t } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const roles = user?.roles || [];
  const sections = sidebarSections(roles, user?.permissions);
  // Matched against every section, so a page reached from the header lights no row.
  const here = currentPage(pathname, visibleSections(roles, user?.permissions))?.section.id;

  return (
    <aside
      className={`flex min-h-screen flex-col bg-gray-900 text-white transition-all duration-300 ${
        collapsed ? "w-16" : "w-64"
      }`}
    >
      <div className="flex items-center justify-between px-4 pb-4 pt-5">
        {/* The product's name, not a section: as a heading it came before each page's h1. */}
        {!collapsed && <p className="whitespace-nowrap pl-2 text-base font-bold">{t("nav.brand")}</p>}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? t("nav.expand") : t("nav.collapse")}
          className="rounded-lg p-2 text-gray-300 hover:bg-gray-800"
        >
          {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3.5 pb-4" aria-label={t("nav.main")}>
        <ul className="space-y-1">
          {sections.map((section) => {
            const Icon = section.icon;
            const active = section.id === here;
            return (
              <li key={section.id}>
                <Link
                  to={section.pages[0].path}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[46px] items-center rounded-lg px-3 text-[15px] font-medium transition-colors ${
                    active ? "bg-blue-600 text-white" : "text-gray-300 hover:bg-gray-800"
                  } ${collapsed ? "justify-center" : "gap-3"}`}
                  title={collapsed ? t(section.labelKey) : undefined}
                >
                  <Icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                  {!collapsed && <span className="flex-1">{t(section.labelKey)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
};

export default Sidebar;
