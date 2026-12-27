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
import BrandMark from "../common/BrandMark";
import { currentPage, sidebarSections, visibleSections } from "./navigation";

interface SidebarProps {
  collapsed?: boolean;
  /** Absent in the phone's drawer, which is closed and not folded. */
  onCollapse?: (collapsed: boolean) => void;
}

const Sidebar: React.FC<SidebarProps> = ({ collapsed = false, onCollapse }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const roles = user?.roles || [];
  const sections = sidebarSections(roles, user?.permissions);
  // Matched against every section, so a page reached from the header lights no row.
  const here = currentPage(pathname, visibleSections(roles, user?.permissions))?.section.id;

  return (
    <aside
      className={`flex min-h-screen w-full flex-1 flex-col bg-gray-900 text-white dark:border-r dark:border-gray-800 dark:bg-gray-950`}
    >
      <div className={`flex items-center px-4 pb-5 pt-5 ${collapsed ? "flex-col gap-3" : "justify-between"}`}>
        {/* The product's name, not a section: as a heading it came before each page's h1. */}
        <p className="flex items-center gap-2.5 whitespace-nowrap pl-1 text-[15px] font-semibold">
          <BrandMark className="h-6 w-6" />
          {!collapsed && t("nav.brand")}
        </p>
        {onCollapse && <button
          type="button"
          onClick={() => onCollapse(!collapsed)}
          aria-label={collapsed ? t("nav.expand") : t("nav.collapse")}
          className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
        >
          {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
        </button>}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={t("nav.main")}>
        <ul className="space-y-1">
          {sections.map((section) => {
            const Icon = section.icon;
            const active = section.id === here;
            return (
              <li key={section.id}>
                <Link
                  to={section.pages[0].path}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-[44px] items-center rounded-lg px-3 text-[15px] font-medium transition-colors ${
                    active ? "bg-gray-800 text-white" : "text-gray-300 hover:bg-gray-800/60 hover:text-white"
                  } ${collapsed ? "justify-center" : "gap-3"}`}
                  title={collapsed ? t(section.labelKey) : undefined}
                >
                  {/* You are here: a strip of marking tape. */}
                  {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-r-sm bg-tape" />}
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
