import React, { useEffect, useState } from 'react';
import { LayoutDashboard, FileText, History, Package, Users, PlusCircle, Coins, LogOut, Car, BarChart2, Menu, X } from 'lucide-react';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onQuickNewBill: () => void;
  onLogout?: () => void;
}

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'billing', label: 'New Bill', icon: FileText },
  { id: 'history', label: 'Bill History', icon: History },
  { id: 'expenses', label: 'Expenses', icon: Coins },
  { id: 'reports', label: 'Reports', icon: BarChart2 },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'vehicle-models', label: 'Vehicle Models', icon: Car },
];

export const Navbar: React.FC<NavbarProps> = ({ activeTab, setActiveTab, onQuickNewBill, onLogout }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const activeLabel = navItems.find((item) => item.id === activeTab)?.label;

  // Mobile menu: close with Escape, and stop the page behind it from scrolling while it is open
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  // If the window grows to desktop width while the menu is open, close it
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = () => {
      if (mq.matches) setMenuOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const goTo = (tab: string) => {
    setActiveTab(tab);
    setMenuOpen(false);
  };

  return (
    <header className="bg-slate-900 text-white shadow-md sticky top-0 z-40 border-b border-slate-800">
      <div className="w-full max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20 gap-2 sm:gap-3 lg:gap-6">

          {/* Left Section: Company Logo Image & Two-Line Header Branding */}
          <div
            className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 xl:shrink-0 cursor-pointer select-none"
            onClick={() => goTo('dashboard')}
          >
            {/* Company Logo Image */}
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white p-1 border border-slate-200 shadow-md flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/garage-logo.png"
                alt="Vicky's Garage Logo"
                className="w-full h-full object-contain"
              />
            </div>

            {/* Two-Line Title: Vicky's Garage on Line 1, Royal Enfield Specialist directly below on Line 2 */}
            <div className="flex flex-col justify-center min-w-0">
              <span className="text-sm sm:text-base font-black tracking-wide text-white whitespace-nowrap leading-tight">
                VICKY'S GARAGE
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-indigo-300 tracking-normal truncate mt-0.5">
                {/* On phones show the current page; on larger screens the shop tagline */}
                <span className="min-[480px]:hidden">{activeLabel || 'Royal Enfield Specialist'}</span>
                <span className="hidden min-[480px]:inline">Royal Enfield Specialist</span>
              </span>
            </div>
          </div>

          {/* Desktop Navigation Menu */}
          <nav className="hidden xl:flex items-center space-x-1 2xl:space-x-1.5 shrink-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-1.5 px-2 2xl:px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Section: Primary Action Button, Logout (desktop) & Menu button (mobile) */}
          <div className="flex items-center space-x-2 shrink-0">
            <button
              onClick={() => {
                setMenuOpen(false);
                onQuickNewBill();
              }}
              aria-label="Create Bill"
              className="flex items-center space-x-1.5 bg-emerald-500 hover:bg-emerald-600 text-white px-3 sm:px-4 h-10 rounded-lg text-xs font-bold shadow-md hover:shadow-lg transition-all whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span className="hidden min-[400px]:inline">Create Bill</span>
            </button>

            {onLogout && (
              <button
                onClick={onLogout}
                title="Sign Out"
                aria-label="Sign Out"
                className="hidden xl:flex items-center space-x-1.5 bg-slate-800 hover:bg-rose-900/80 text-slate-300 hover:text-white border border-slate-700 px-3 h-10 rounded-lg text-xs font-semibold transition-all whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline">Logout</span>
              </button>
            )}

            {/* Hamburger (phones, tablets & small laptops) */}
            <button
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              className="xl:hidden flex items-center justify-center w-10 h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition-colors"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu: dimmed backdrop + drop-down panel */}
      {menuOpen && (
        <>
          <div
            className="xl:hidden fixed inset-x-0 bottom-0 top-16 sm:top-20 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <nav
            id="mobile-menu"
            aria-label="Main menu"
            className="xl:hidden absolute inset-x-0 top-full bg-slate-900 border-b border-slate-700 shadow-2xl px-4 sm:px-6 pt-3 pb-4 max-h-[calc(100dvh-4rem)] overflow-y-auto"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => goTo(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-2.5 px-3.5 h-12 rounded-xl text-sm font-semibold text-left transition-colors ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-800/70 text-slate-200 hover:bg-slate-800 active:bg-slate-700'
                    }`}
                  >
                    <Icon className="w-4.5 h-4.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {onLogout && (
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="mt-3 w-full flex items-center justify-center gap-2 h-12 rounded-xl text-sm font-semibold bg-rose-950/70 text-rose-300 border border-rose-800 hover:bg-rose-900/70 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            )}
          </nav>
        </>
      )}
    </header>
  );
};
