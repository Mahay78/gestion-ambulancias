import React from 'react';
import { LayoutDashboard, LayoutGrid, Menu, Truck } from 'lucide-react';

interface MobileBottomNavProps {
  activeTab: string;
  onSelectTab: (tab: 'dashboard' | 'pizarra' | 'fleet') => void;
  onOpenMenu: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenMenu,
}) => {
  const tabs: {
    id: 'dashboard' | 'pizarra' | 'fleet';
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'dashboard',
      label: 'Panel',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'pizarra',
      label: 'Pizarra',
      icon: <LayoutGrid className="w-5 h-5" />,
    },
    {
      id: 'fleet',
      label: 'Flota',
      icon: <Truck className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label="Navegación móvil"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 safe-bottom shadow-[0_-4px_20px_rgba(0,0,0,0.25)] print:hidden"
    >
      <div className="grid grid-cols-4 items-center max-w-md mx-auto">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onSelectTab(tab.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                isActive
                  ? 'text-blue-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition ${
                  isActive ? 'bg-blue-600/20 text-blue-400' : ''
                }`}
              >
                {tab.icon}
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
