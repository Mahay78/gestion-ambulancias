import React from 'react';
import {
  ClipboardCheck,
  LayoutGrid,
  Menu,
  Package,
  Truck,
  Wrench,
} from 'lucide-react';
import { UserRole } from '../../types';

export type MobileNavTabId =
  | 'pizarra'
  | 'fleet'
  | 'workorders'
  | 'checklist'
  | 'parts';

interface MobileBottomNavProps {
  activeTab: string;
  currentRole?: UserRole;
  criticalCount?: number;
  openOrdersCount?: number;
  onSelectTab: (tab: MobileNavTabId) => void;
  onOpenMenu: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  currentRole = 'Encargado',
  criticalCount = 0,
  openOrdersCount = 0,
  onSelectTab,
  onOpenMenu,
}) => {
  const tabs: {
    id: MobileNavTabId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeTone?: 'rose' | 'amber';
  }[] = [
    {
      id: 'pizarra',
      label: 'Pizarra',
      icon: <LayoutGrid className="w-5 h-5" />,
      badge: criticalCount > 0 ? criticalCount : undefined,
      badgeTone: 'rose',
    },
    {
      id: 'fleet',
      label: 'Flota',
      icon: <Truck className="w-5 h-5" />,
    },
    currentRole === 'Encargado'
      ? {
          id: 'workorders',
          label: 'Órdenes',
          icon: <Wrench className="w-5 h-5" />,
          badge: openOrdersCount > 0 ? openOrdersCount : undefined,
          badgeTone: 'amber',
        }
      : {
          id: 'checklist',
          label: 'Partes',
          icon: <ClipboardCheck className="w-5 h-5" />,
        },
    {
      id: 'parts',
      label: 'Almacén',
      icon: <Package className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label="Navegación móvil"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 safe-bottom shadow-[0_-4px_20px_rgba(0,0,0,0.28)] print:hidden"
    >
      <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
        {tabs.map((tab) => {
          const isActive =
            activeTab === tab.id ||
            (tab.id === 'fleet' && activeTab === 'preventive') ||
            (tab.id === 'workorders' && activeTab === 'workshops');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onSelectTab(tab.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`relative py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                isActive
                  ? 'text-blue-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div
                className={`relative p-1.5 rounded-xl transition ${
                  isActive ? 'bg-blue-600/25 text-blue-300' : ''
                }`}
              >
                {tab.icon}
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span
                    className={`absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black text-white flex items-center justify-center tabular-nums leading-none ${
                      tab.badgeTone === 'rose' ? 'bg-rose-600' : 'bg-amber-500'
                    }`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenMenu}
          className="py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-slate-400 hover:text-slate-200 transition"
        >
          <div className="p-1.5 rounded-xl">
            <Menu className="w-5 h-5" />
          </div>
          <span>Menú</span>
        </button>
      </div>
    </nav>
  );
};
