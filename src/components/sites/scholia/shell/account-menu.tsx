"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Theme, User } from "@/types";
import { useAuth } from "@/hooks/use-auth";
import { GoogleButton } from "@/components/sites/scholia/auth/sign-in-dialog";
import { useTheme } from "@/hooks/use-theme";
import { ChevronsUpDownIcon, HelpIcon, LogoutIcon, SettingsIcon, ThemeIcon, UserIcon } from "@/components/sites/scholia/icons";

/** Sidebar footer: the account row and its menu (theme, settings, help, log in / out). */

export function Avatar({ user, big }: { user: User | null; big?: boolean }) {
  const cls = "acct-avatar" + (big ? " lg" : "");
  if (!user)
    return (
      <span className={`${cls} guest`}>
        <UserIcon width={big ? 20 : 16} height={big ? 20 : 16} />
      </span>
    );
  if (user.avatar_url)
    return (
      <span className={cls}>
        {/* eslint-disable-next-line @next/next/no-img-element -- remote avatar, any host */}
        <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" />
      </span>
    );
  return <span className={cls}>{(user.name || "?").trim().charAt(0).toUpperCase()}</span>;
}

function ThemeRow() {
  const { theme, setTheme } = useTheme();
  const options: [Theme, string][] = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["system", "Auto"],
  ];
  return (
    <div className="acct-item static">
      <ThemeIcon />
      <span className="flex-1">Theme</span>
      <span className="acct-seg" role="group" aria-label="Theme">
        {options.map(([key, label]) => (
          <button key={key} type="button" className={theme === key ? "on" : ""} onClick={(e) => { e.stopPropagation(); setTheme(key); }}>
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}

function Item({ icon: Icon, label, danger, onClick }: { icon: typeof SettingsIcon; label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`acct-item ${danger ? "danger" : ""}`} onClick={onClick}>
      <Icon />
      <span className="flex-1">{label}</span>
    </button>
  );
}

export function AccountMenu({ onAction }: { onAction: () => void }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const act = (fn: () => void) => () => {
    setOpen(false);
    onAction();
    fn();
  };
  const go = (path: string) => act(() => router.push(path));

  return (
    <div id="acct" className="relative" ref={root}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          id="acctBtn"
          className="acct-row"
          aria-haspopup="menu"
          aria-expanded={open}
          title={user ? user.name : "Guest"}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
        >
          <Avatar user={user} />
          {user ? (
            <>
              <span className="sb-label flex-1 min-w-0">
                <span className="acct-name block">{user.name}</span>
                <span className="acct-sub block">{user.email}</span>
              </span>
              <ChevronsUpDownIcon className="sb-label acct-chev" width={16} height={16} />
            </>
          ) : (
            <span className="sb-label flex-1 min-w-0">
              <span className="acct-name block">Guest</span>
              <span className="acct-sub block">Saved on this device</span>
            </span>
          )}
        </button>
      </div>
      <div id="acctMenu" className={`acct-menu ${open ? "" : "hidden"}`} role="menu">
        {open &&
          (user ? (
            <>
              <div className="px-3 pt-3 pb-2 flex items-center gap-3">
                <Avatar user={user} big />
                <div className="min-w-0">
                  <p className="acct-name">{user.name}</p>
                  <p className="acct-sub">{user.email}</p>
                </div>
              </div>
              <div className="acct-sep" />
              <Item icon={SettingsIcon} label="Settings" onClick={go("/settings/")} />
              <ThemeRow />
              <Item icon={HelpIcon} label="Help & FAQ" onClick={go("/help/")} />
              <div className="acct-sep" />
              <Item icon={LogoutIcon} label="Log out" danger onClick={act(() => void logout())} />
            </>
          ) : (
            <>
              <div className="px-3 pt-3 pb-2">
                <div className="flex items-center gap-3">
                  <Avatar user={null} big />
                  <div className="min-w-0">
                    <p className="acct-name">Guest</p>
                    <p className="acct-sub">Not signed in</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  Your library is saved on this device only. Sign in with Google to back it up and use it on your other devices.
                </p>
                <div className="mt-3" onClick={() => setOpen(false)}>
                  <GoogleButton className="w-full" />
                </div>
              </div>
              <div className="acct-sep" />
              <ThemeRow />
              <Item icon={SettingsIcon} label="Settings" onClick={go("/settings/")} />
              <Item icon={HelpIcon} label="Help & FAQ" onClick={go("/help/")} />
            </>
          ))}
      </div>
    </div>
  );
}
