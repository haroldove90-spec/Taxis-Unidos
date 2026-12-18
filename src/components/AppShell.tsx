import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  type LucideIcon,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
}

interface AppShellProps {
  roleLabel: string;
  userSubtitle: string;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  roleLabel,
  userSubtitle,
  navItems,
  activeTab,
  onSelectTab,
  onLogout,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#F7F7F8] text-black">
      {/* Cabecera Institucional Unificada */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-neutral-200 px-3 sm:px-5 flex items-center justify-between gap-3 pt-safe">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo className="h-8 sm:h-9 w-auto object-contain shrink-0" />
          <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm text-neutral-600 truncate">
            <span className="font-bold text-black whitespace-nowrap">{roleLabel}</span>
            <span aria-hidden="true" className="text-neutral-300">
              ·
            </span>
            <span className="truncate">{userSubtitle}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-black px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Cerrar sesión"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      {/* Main Content Area: Collapsible Desktop Sidebar + Full-Width Workspace */}
      <div className="flex-1 flex w-full min-h-0">
        {/* Menú Lateral Desplegable en Escritorio */}
        <aside
          aria-label="Menú lateral"
          className={`hidden lg:flex flex-col justify-between bg-white border-r border-neutral-200 transition-all duration-200 shrink-0 ${
            sidebarCollapsed ? 'w-20' : 'w-64'
          }`}
        >
          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between px-2 py-1.5 mb-2">
              {!sidebarCollapsed && (
                <span className="text-xs font-semibold text-neutral-500 whitespace-nowrap">
                  Módulos
                </span>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                className="min-h-[36px] min-w-[36px] ml-auto flex items-center justify-center rounded-lg hover:bg-neutral-100 text-neutral-600 cursor-pointer"
                aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
              >
                {sidebarCollapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <ChevronLeft className="w-4 h-4" />
                )}
              </button>
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[46px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#EB2026] text-white'
                      : 'text-neutral-700 hover:bg-neutral-100 hover:text-black'
                  }`}
                  title={item.label}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {!sidebarCollapsed && (
                    <span className="flex-1 text-left whitespace-nowrap truncate">
                      {item.label}
                    </span>
                  )}
                  {!sidebarCollapsed && item.badgeCount ? (
                    <span
                      className={`font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                        isActive ? 'bg-black/25 text-white' : 'bg-[#EB2026] text-white'
                      }`}
                    >
                      {item.badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="p-3 border-t border-neutral-200 space-y-1.5">
            <PWAInstallButton variant="sidebar" collapsed={sidebarCollapsed} />
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-neutral-700 hover:bg-neutral-100 hover:text-black transition-colors cursor-pointer"
              title="Cerrar sesión"
            >
              <LogOut className="w-5 h-5 shrink-0" />
              {!sidebarCollapsed && <span className="whitespace-nowrap">Cerrar sesión</span>}
            </button>
          </div>
        </aside>

        {/* Full-Width Workspace */}
        <main className="flex-1 min-w-0 w-full pb-[68px] lg:pb-0 flex flex-col">
          {children}
        </main>
      </div>

      {/* Navegación Móvil y Tablet (Bottom Bar) — Fondo institucional #EB2026 */}
      <nav
        aria-label="Navegación principal"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#EB2026] text-white border-t border-black/15 shadow-lg pb-safe"
      >
        <div
          className="grid items-center h-[58px]"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[48px] px-1 transition-colors cursor-pointer ${
                  isActive ? 'text-white bg-black/20' : 'text-white/80 hover:text-white'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 2} />
                  {item.badgeCount ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-black text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {item.badgeCount}
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] font-semibold leading-tight mt-0.5 whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
